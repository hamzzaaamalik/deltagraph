import { Configuration, OpenAIApi } from 'openai';
import config from '../../config';

export enum QuestionIntent {
  WHERE_CALCULATED = 'WHERE_CALCULATED',
  WHAT_BREAKS_IF = 'WHAT_BREAKS_IF',
  DIFF_FROM_BASELINE = 'DIFF_FROM_BASELINE',
  WHO_USES = 'WHO_USES',
  UNKNOWN = 'UNKNOWN',
}

interface RouterResult {
  intent: QuestionIntent;
  entities: {
    field?: string;
    object?: string;
    module?: string;
    table?: string;
    column?: string;
  };
  confidence: number;
}

export class NLPRouter {
  private openai: OpenAIApi | null = null;
  
  constructor() {
    // Initialize OpenAI client if API key is provided
    if (config.openaiApiKey) {
      const configuration = new Configuration({
        apiKey: config.openaiApiKey,
      });
      this.openai = new OpenAIApi(configuration);
    }
  }
  
  /**
   * Route a question to the appropriate intent and extract entities
   */
  async routeQuestion(question: string): Promise<RouterResult> {
    // Try regex patterns first
    const regexResult = this.matchRegexPatterns(question);
    
    // If regex found a confident match, return it
    if (regexResult.confidence > 0.7) {
      return regexResult;
    }
    
    // If OpenAI is available, use it for better NL understanding
    if (this.openai) {
      try {
        return await this.routeWithLLM(question);
      } catch (error) {
        console.error('Error using LLM for routing:', error);
        // Fall back to regex result
        return regexResult;
      }
    }
    
    // Otherwise, return the regex result
    return regexResult;
  }
  
  /**
   * Match the question against regex patterns
   */
  private matchRegexPatterns(question: string): RouterResult {
    const normalizedQuestion = question.toLowerCase();
    
    // WHERE_CALCULATED patterns
    const whereCalculatedPatterns = [
      /where\s+is\s+(.*?)\s+calculated/i,
      /how\s+is\s+(.*?)\s+computed/i,
      /what\s+calculates\s+(.*)/i,
      /who\s+calculates\s+(.*)/i,
      /source\s+of\s+(.*)/i,
    ];
    
    for (const pattern of whereCalculatedPatterns) {
      const match = normalizedQuestion.match(pattern);
      if (match && match[1]) {
        return {
          intent: QuestionIntent.WHERE_CALCULATED,
          entities: { field: match[1].trim() },
          confidence: 0.85,
        };
      }
    }
    
    // WHAT_BREAKS_IF patterns
    const whatBreaksPatterns = [
      /what\s+breaks\s+if\s+(?:we|I)\s+change\s+(.*)/i,
      /what\s+happens\s+if\s+(?:we|I)\s+modify\s+(.*)/i,
      /impact\s+of\s+changing\s+(.*)/i,
      /dependency\s+on\s+(.*)/i,
      /what\s+depends\s+on\s+(.*)/i,
    ];
    
    for (const pattern of whatBreaksPatterns) {
      const match = normalizedQuestion.match(pattern);
      if (match && match[1]) {
        return {
          intent: QuestionIntent.WHAT_BREAKS_IF,
          entities: { object: match[1].trim() },
          confidence: 0.8,
        };
      }
    }
    
    // DIFF_FROM_BASELINE patterns
    const diffPatterns = [
      /diff(?:erence)?\s+(?:from|between)\s+baseline\s+(?:for|of)\s+(.*)/i,
      /how\s+(?:does|is)\s+(.*)\s+differ\s+from\s+standard/i,
      /customization\s+in\s+(.*)/i,
      /what\s+changed\s+in\s+(.*)/i,
    ];
    
    for (const pattern of diffPatterns) {
      const match = normalizedQuestion.match(pattern);
      if (match && match[1]) {
        return {
          intent: QuestionIntent.DIFF_FROM_BASELINE,
          entities: { module: match[1].trim() },
          confidence: 0.75,
        };
      }
    }
    
    // WHO_USES patterns
    const whoUsesPatterns = [
      /who\s+uses\s+(.*)/i,
      /what\s+uses\s+(.*)/i,
      /consumers\s+of\s+(.*)/i,
      /usage\s+of\s+(.*)/i,
    ];
    
    for (const pattern of whoUsesPatterns) {
      const match = normalizedQuestion.match(pattern);
      if (match && match[1]) {
        // Try to determine if it's a table or column
        const entity = match[1].trim();
        if (entity.includes('.')) {
          // Likely a column
          const [table, column] = entity.split('.');
          return {
            intent: QuestionIntent.WHO_USES,
            entities: { table, column },
            confidence: 0.8,
          };
        } else {
          // Likely a table
          return {
            intent: QuestionIntent.WHO_USES,
            entities: { table: entity },
            confidence: 0.7,
          };
        }
      }
    }
    
    // Default: unknown intent
    return {
      intent: QuestionIntent.UNKNOWN,
      entities: {},
      confidence: 0.1,
    };
  }
  
  /**
   * Route the question using a language model
   */
  private async routeWithLLM(question: string): Promise<RouterResult> {
    if (!this.openai) {
      throw new Error('OpenAI client not initialized');
    }
    
    const systemPrompt = `
      You are a specialized routing system for a code analysis tool. Analyze the question and classify it into one of these intents:
      
      1. WHERE_CALCULATED: Questions about where a field or metric is calculated
      2. WHAT_BREAKS_IF: Questions about the impact of changing something
      3. DIFF_FROM_BASELINE: Questions about differences between custom code and standard baseline
      4. WHO_USES: Questions about who/what uses a table or column
      
      Also extract relevant entities. Return your answer as JSON with intent, entities, and confidence.
    `;
    
    const response = await this.openai.createChatCompletion({
      model: 'gpt-3.5-turbo',
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: question }
      ],
      temperature: 0.1,
    });
    
    try {
      const content = response.data.choices[0]?.message?.content;
      if (!content) {
        throw new Error('Empty response from LLM');
      }
      
      // Try to parse the JSON response
      const jsonMatch = content.match(/\{[\s\S]*\}/);
      if (jsonMatch) {
        const result = JSON.parse(jsonMatch[0]) as RouterResult;
        
        // Validate intent
        if (!Object.values(QuestionIntent).includes(result.intent)) {
          result.intent = QuestionIntent.UNKNOWN;
        }
        
        // Ensure confidence is present
        if (typeof result.confidence !== 'number') {
          result.confidence = 0.5;
        }
        
        return result;
      }
    } catch (error) {
      console.error('Error parsing LLM response:', error);
    }
    
    // Fall back to regex if we couldn't parse LLM response
    return this.matchRegexPatterns(question);
  }
}

// Export a singleton instance
export const nlpRouter = new NLPRouter();