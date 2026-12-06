// Live (pilot) mode configuration.
// Fill in the two values from Supabase → Project Settings → API.
// The "anon public" key is designed to be public: data is protected by the
// row-level security rules in supabase/schema.sql and by each user's login.
// Leave both empty to run the fictional demo only.
// The demo is always available by adding ?demo to the address.
export const SUPABASE_URL = '';
export const SUPABASE_ANON_KEY = '';
