import { sql } from 'drizzle-orm'
import { check, integer, primaryKey, sqliteTable, text } from 'drizzle-orm/sqlite-core'

export const records = sqliteTable('trackora_records', {
  owner: text('owner_id').notNull(),
  key: text('record_key').notNull(),
  value: text('value_json').notNull(),
  revision: integer('revision').notNull(),
}, table => [
  primaryKey({columns: [table.owner, table.key]}),
  check('positive_revision', sql`${table.revision} > 0`),
])

export const profiles = sqliteTable('profiles', {
  owner:text('owner').primaryKey(), code:text('code').notNull().unique(), name:text('name').notNull(), moods:text('moods').notNull()
})
export const friendships = sqliteTable('friendships', {
  sender:text('sender').notNull(), recipient:text('recipient').notNull(), accepted:integer('accepted').notNull()
}, t=>[primaryKey({columns:[t.sender,t.recipient]})])
export const trips = sqliteTable('shared_trips', {
  id:text('id').primaryKey(), title:text('title').notNull(), members:text('members').notNull(), itinerary:text('itinerary').notNull(), revision:integer('revision').notNull()
})

export const logins = sqliteTable('travel_logins', {
 owner:text('owner').primaryKey(), phone:text('phone').notNull().unique(), hash:text('hash').notNull(),
 salt:text('salt').notNull(), vibe:text('vibe').notNull(), climate:text('climate').notNull(),
 session:text('session').notNull(), expires:integer('expires').notNull()
})
export const challenges = sqliteTable('travel_challenges', {
 owner:text('owner').primaryKey(), phone:text('phone').notNull(), sid:text('sid').notNull(),
 started:integer('started').notNull(), window:integer('window').notNull(), sends:integer('sends').notNull(), attempts:integer('attempts').notNull()
})

export const travelGroups = sqliteTable('travel_groups', {
  id: text('id').primaryKey(),
  title: text('title').notNull(),
  listed: integer('listed').notNull(),
  members: text('members').notNull(),
})

// Ordered reference content shared across visitors. Account writes stay in their own tables.
export const siteContent = sqliteTable('site_content', {
  section:text('section').notNull(), position:integer('position').notNull(), payload:text('payload').notNull()
}, t=>[primaryKey({columns:[t.section,t.position]}),check('valid_content_json',sql`json_valid(${t.payload})`)])

export const tripPreferences = sqliteTable('trip_preferences', {
  trip:text('trip').notNull().references(()=>trips.id),member:text('member').notNull().references(()=>profiles.code),
  choices:text('choices').notNull()
}, t=>[primaryKey({columns:[t.trip,t.member]})])
