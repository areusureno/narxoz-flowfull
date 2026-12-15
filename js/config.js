// Публичная конфигурация Narxoz Flow 4.0
// Никаких паролей, токенов или личных маркеров разработчика!
export const CONFIG = {
  APP_NAME: 'Narxoz Flow',
  APP_VERSION: '4.5',
  UNIVERSITY: 'Narxoz University',
  DEFAULT_GROUP: 'Narxoz University',
  DEFAULT_MAJOR: 'Бакалавриат · Narxoz',
  DEFAULT_CREDIT_PRICE_KZT: 35000,
  UNIVERSITY_EMAIL_DOMAIN: 'narxoz.kz',
  TELEGRAM_BOT_USERNAME: 'narxozflow_bot',

  // Публичные ключи Supabase (защищены строгими RLS-политиками)
  SUPABASE_URL: 'https://pcaroixxpeefkzkxzlci.supabase.co',
  SUPABASE_ANON_KEY: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InBjYXJvaXh4cGVlZmt6a3h6bGNpIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTU1NzM4NzgsImV4cCI6MjExMTE0OTg3OH0.J48NSShbbwH6YKwJNzeVET866U2Th0KPh0mN0300VVk',

  // URL задеплоенных Edge Functions и API
  AI_EDGE_URL: 'https://pcaroixxpeefkzkxzlci.supabase.co/functions/v1/ai-study',
  CANVAS_EDGE_URL: 'https://pcaroixxpeefkzkxzlci.supabase.co/functions/v1/canvas-sync',
  TELEGRAM_BOT_EDGE_URL: 'https://pcaroixxpeefkzkxzlci.supabase.co/functions/v1/telegram-bot',
  CALENDAR_EDGE_URL: 'https://pcaroixxpeefkzkxzlci.supabase.co/functions/v1/calendar-feed',
  CANVAS_DEFAULT_URL: 'https://canvas.narxoz.kz',
  DU_STATUS_API: '/api/du-status',
};
