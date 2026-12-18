import {createClient} from '@supabase/supabase-js';
window.db = createClient(PROJECT_URL, PUBLIC_KEY);
