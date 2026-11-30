import { NextResponse } from 'next/server';

/**
 * Shared per-authenticated-user rate limit backed by Postgres.
 * Unlike an in-memory Map, this works across serverless instances and regions.
 * The 010_performance_hardening migration must be applied before enabling callers.
 */
export async function enforceDatabaseRateLimit(
  supabase: any,
  action: string,
  limit: number,
  windowSeconds = 60,
) {
  const { data, error } = await supabase.rpc('consume_api_rate_limit', {
    p_action: action,
    p_limit: limit,
    p_window_seconds: windowSeconds,
  });

  if (error || !data || typeof data.allowed !== 'boolean') {
    console.error('Database rate limiter unavailable:', error?.message || 'Invalid response');
    return {
      response: NextResponse.json(
        { error: 'Request protection is temporarily unavailable. Please try again shortly.' },
        { status: 503, headers: { 'Cache-Control': 'no-store' } },
      ),
    };
  }

  if (!data.allowed) {
    const retryAfter = Math.max(1, Number(data.retry_after) || windowSeconds);
    return {
      response: NextResponse.json(
        { error: 'Too many requests. Please wait before trying again.' },
        {
          status: 429,
          headers: {
            'Retry-After': String(retryAfter),
            'Cache-Control': 'no-store',
            'X-RateLimit-Limit': String(limit),
            'X-RateLimit-Remaining': '0',
          },
        },
      ),
    };
  }

  return { response: null as null };
}
