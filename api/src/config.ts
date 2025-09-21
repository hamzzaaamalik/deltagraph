import dotenv from 'dotenv';
import path from 'path';

// Load environment variables from .env file if present
dotenv.config();

interface Config {
  port: number;
  postgres: {
    url: string;
  };
  apiKey: string;
  openaiApiKey: string | null;
  workDir: string;
}

const config: Config = {
  port: parseInt(process.env.PORT || '8080', 10),
  postgres: {
    url: process.env.POSTGRES_URL || 'postgres://postgres:postgres@localhost:5432/deltagraph',
  },
  apiKey: process.env.API_KEY || 'changeme',
  openaiApiKey: process.env.OPENAI_API_KEY || null,
  workDir: path.resolve(process.env.WORK_DIR || '/tmp/deltagraph'),
};

export default config;