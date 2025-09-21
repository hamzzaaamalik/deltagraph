# DeltaGraph Demo Narration

## Introduction

Hello and welcome to the DeltaGraph demo. DeltaGraph is an explainable customization analyzer that helps enterprises understand their ERP-like codebases. Today, I'll walk you through how DeltaGraph can answer critical questions about your code.

## Setting up the Demo

First, let's prepare our demo environment:

```bash
# Generate our demo repository zip
bash scripts/make_demo_zip.sh

# Start the application
docker compose up -d
```

This will start our Fastify API and PostgreSQL database, ready to analyze code.

## Ingesting a Repository

The first step is to ingest a repository for analysis:

```bash
curl -H "x-api-key: changeme" -F source=zip -F file=@demo.zip http://localhost:8080/ingest
```

DeltaGraph is now parsing our demo ERP codebase, which includes:
- Standard modules for pricing, taxes, and posting
- Custom overrides for specific business requirements
- ETL jobs that depend on these modules
- Database schemas that define the data model

Notice we get counts of standard vs. custom objects, making it easy to see the extent of customization.

## Answering Key Questions

Now let's ask some critical business questions:

### 1. "Where is VAT calculated for EU B2C orders?"

```bash
curl -H "x-api-key: changeme" -H "content-type: application/json" \
  -d '{"question":"Where is VAT calculated for EU B2C orders?"}' \
  http://localhost:8080/ask
```

DeltaGraph answers by showing us that VAT is calculated in the custom ZVAT_OVERRIDES.sql file, which overrides standard VAT handling. It provides concrete evidence with file paths and line numbers where we can verify this information.

### 2. "What breaks if we change the tax_rate field?"

```bash
curl -H "x-api-key: changeme" "http://localhost:8080/graph/impact?key=schemas/ddl.sql#invoice_items.tax_rate"
```

This is a critical question during system changes. DeltaGraph shows us:
- The invoices_to_dw ETL job would be affected
- Several SQL functions depend on this field
- There's a potential issue: the ETL job expects tax_rate as a fraction (0.19) but our custom code is using percentages (19)

This impact analysis helps us avoid unexpected breakages during system changes.

### 3. "What custom code diverges from standard?"

```bash
curl -H "x-api-key: changeme" http://localhost:8080/delta/summary
```

DeltaGraph identifies:
- Overridden standard functionality (highest risk)
- Modified standard components
- Custom additions to the codebase

Each difference is explained with a reason, such as "overrides core pricing affecting 2 jobs."

## The Value Proposition

DeltaGraph transforms how teams understand ERP customizations by:

1. **Making implicit knowledge explicit** - No more relying on tribal knowledge
2. **Reducing risk during changes** - Understand impacts before making modifications
3. **Providing evidence-based answers** - Every conclusion is backed by concrete source references
4. **Scaling system understanding** - New team members can quickly grasp complex dependencies

This translates to faster development cycles, reduced regression risks, and more confident system evolution.

## Next Steps

That completes our demo of DeltaGraph. In a production environment, you would:

1. Connect it to your actual codebase (via Git or file upload)
2. Integrate with your development workflow
3. Use the insights for change planning and documentation

Thank you for your time!
