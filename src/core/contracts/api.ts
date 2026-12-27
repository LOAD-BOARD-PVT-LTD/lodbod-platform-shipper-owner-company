export type BackendDriver = "mock" | "legacy" | "rust";

export interface ApiMeta {
  page?: number;
  limit?: number;
  total?: number;
  hasNextPage?: boolean;
  requestId?: string;
}

export interface ApiErrorPayload {
  code: string;
  message: string;
  fieldErrors?: Record<string, string>;
  retryAfterSeconds?: number;
}

export interface ApiEnvelope<T> {
  success: boolean;
  data: T | null;
  error: ApiErrorPayload | null;
  meta?: ApiMeta;
}

export interface PaginatedList<T> {
  items: T[];
  total: number;
  page: number;
  limit: number;
  hasNextPage: boolean;
}

export interface RequestContext {
  accessToken?: string;
  requestId?: string;
  signal?: AbortSignal;
  cacheTags?: string[];
  revalidateSeconds?: number | false;
}

export type HttpMethod = "GET" | "POST" | "PUT" | "PATCH" | "DELETE";

export interface BackendRestAdapter {
  readonly driver: BackendDriver;
  request<TReq = unknown, TRes = unknown>(
    method: HttpMethod,
    path: string,
    options?: {
      query?: Record<string, string | number | boolean | undefined>;
      body?: TReq;
      ctx?: RequestContext;
      headers?: Record<string, string>;
      rawBody?: BodyInit;
    }
  ): Promise<ApiEnvelope<TRes>>;
}

export function okEnvelope<T>(data: T, meta?: ApiMeta): ApiEnvelope<T> {
  return {
    success: true,
    data,
    error: null,
    meta,
  };
}

export function errEnvelope<T = never>(
  code: string,
  message: string,
  fieldErrors?: Record<string, string>,
  retryAfterSeconds?: number
): ApiEnvelope<T> {
  return {
    success: false,
    data: null,
    error: {
      code,
      message,
      fieldErrors,
      retryAfterSeconds,
    },
  };
}
