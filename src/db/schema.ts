import { sqliteTable, text, integer } from 'drizzle-orm/sqlite-core'

export const dbItems = sqliteTable('db_items', {
  id: text('id').primaryKey(),
  key: text('key').notNull().unique(),
  value: text('value').notNull(),
  updatedAt: integer('updated_at', { mode: 'timestamp' }).notNull()
})
