# Database schema rationale

The schema is designed for a local SQLite MVP that can later scale to multiple users without changing the overall shape of the data model.

- `users` is separate so the app can support multiple accounts in the future.
- `boards` is keyed by `user_id` so the MVP can still enforce one board per user.
- `board_columns` and `cards` are normalized enough to support column reordering and card movement without duplicating board structure.
- `ai_conversations` and `ai_messages` keep chat context available for future AI features.

SQLite is a good fit here because the app runs locally, the dataset is small, and it keeps setup simple for development and testing.