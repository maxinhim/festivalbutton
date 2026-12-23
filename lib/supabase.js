import { createClient } from '@supabase/supabase-js';

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

// 환경 변수가 없으면 null 을 돌려주고, 화면에서 설정 안내를 보여 줍니다.
export const supabase = url && key ? createClient(url, key) : null;
