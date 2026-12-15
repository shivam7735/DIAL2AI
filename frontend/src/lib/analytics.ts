
const API_BASE_URL =
  process.env.NEXT_PUBLIC_API_URL ||
  "http://127.0.0.1:8000";


export interface SessionSource {
  source: string;
  total: number;
}


export interface AnalyticsData {
  total_sessions: number;
  total_questions: number;
  average_duration: number;
  completed_sessions: number;
  active_sessions: number;
  sources: SessionSource[];
}


export async function getAnalytics(
  signal?: AbortSignal
): Promise<AnalyticsData> {

  const response = await fetch(
    `${API_BASE_URL}/analytics`,
    {
      method: "GET",
      cache: "no-store",
      signal,
    }
  );

  if (!response.ok) {
    throw new Error(
      "Unable to retrieve analytics data."
    );
  }

  return response.json();
}
