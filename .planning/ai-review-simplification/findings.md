# Findings

- knowledge-review.tsx currently has four navigation choices and defaults to raw annotations. KnowledgeExtraction is always mounted inside a hidden wrapper; preserve that lifecycle.
- PromptReview independently loads history and generates suggestions, explicitly without application/publish. Difference evidence must not gate this flow.
- AiReviewDiff already provides rule statistics, filters, pagination and expandable original context. Reuse unchanged; preserve APIs and lib calculations.
- KnowledgeExtraction automatically advances pending records and ingests completed results; do not modify this component.
- Existing tests use node:test through tsx, including source-contract checks and mocked backend/model tests. These do not validate a live browser or actual model.
