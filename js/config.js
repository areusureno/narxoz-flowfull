// Публичная конфигурация Narxoz Flow 2.0
// ВАЖНО: Никаких паролей админа или секретных ключей здесь нет и не должно быть!
// Админ-роль назначается исключительно в базе Supabase (см. supabase-schema.sql).
export const CONFIG = {
  APP_NAME: 'Narxoz Flow',
  APP_VERSION: '2.0',
  UNIVERSITY: 'Narxoz University',
  DEFAULT_GROUP: 'Narxoz · IT · 1 курс',

  // Публичные ключи Supabase (безопасно для фронтенда при включённых строгих RLS-политиках)
  SUPABASE_URL: 'https://pcaroixxpeefkzkxzlci.supabase.co',
  SUPABASE_ANON_KEY: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InBjYXJvaXh4cGVlZmt6a3h6bGNpIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTU1NzM4NzgsImV4cCI6MjExMTE0OTg3OH0.J48NSShbbwH6YKwJNzeVET866U2Th0KPh0mN0300VVk',

  // Опционально: URL задеплоенной Supabase Edge Function для AI-помощника (Gemini API)
  AI_EDGE_URL: 'https://pcaroixxpeefkzkxzlci.supabase.co/functions/v1/ai-study',
};
