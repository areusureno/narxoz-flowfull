// Публичная конфигурация Narxoz Flow 2.0
// ВАЖНО: Никаких паролей админа или секретных ключей здесь нет и не должно быть!
// Админ-роль назначается исключительно в базе Supabase (см. supabase-schema.sql).
export const CONFIG = {
  APP_NAME: 'Narxoz Flow',
  APP_VERSION: '3.0',
  UNIVERSITY: 'Narxoz University',
  DEFAULT_GROUP: 'Кибербезопасность · IT-1',
  DEFAULT_MAJOR: '6В06301 · 1 курс',
  UNIVERSITY_EMAIL_DOMAIN: 'narxoz.kz',

  // Публичные ключи Supabase (безопасно для фронтенда при включённых строгих RLS-политиках)
  SUPABASE_URL: 'https://pcaroixxpeefkzkxzlci.supabase.co',
  SUPABASE_ANON_KEY: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InBjYXJvaXh4cGVlZmt6a3h6bGNpIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTU1NzM4NzgsImV4cCI6MjExMTE0OTg3OH0.J48NSShbbwH6YKwJNzeVET866U2Th0KPh0mN0300VVk',

  // URL задеплоенных Supabase Edge Functions
  AI_EDGE_URL: 'https://pcaroixxpeefkzkxzlci.supabase.co/functions/v1/ai-study',
  CANVAS_EDGE_URL: 'https://pcaroixxpeefkzkxzlci.supabase.co/functions/v1/canvas-sync',
  CANVAS_DEFAULT_URL: 'https://canvas.narxoz.kz',
};
