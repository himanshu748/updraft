import {
  type CheckCourseRsp,
  type DayRsp,
  Endpoint,
  EndpointMethod,
  type ErrorRsp,
  type FeaturedChase,
  type JoinRsp,
  type PublishCourseRsp,
  type RunReq,
  type RunRsp,
  type ShareReq,
  type ShareRsp,
} from '../shared/api.ts'
import type {Layout} from '../shared/community.ts'

async function call<T>(
  endpoint: Endpoint,
  body?: unknown,
  signal?: AbortSignal,
  query = '',
): Promise<T> {
  const method = EndpointMethod[endpoint]
  const rsp = await fetch(`/${endpoint}${query}`, {
    method,
    headers:
      method === 'POST' ? {'Content-Type': 'application/json'} : undefined,
    body: body === undefined ? undefined : JSON.stringify(body),
    signal,
  })
  const json = (await rsp.json()) as T | ErrorRsp
  if (!rsp.ok) throw Error((json as ErrorRsp).error ?? `HTTP ${rsp.status}`)
  return json as T
}

async function callWithTimeout<T>(
  endpoint: Endpoint,
  timeoutMs: number,
  body?: unknown,
  query = '',
): Promise<T> {
  const request = new AbortController()
  const timeout = setTimeout(() => request.abort(), timeoutMs)
  try {
    return await call<T>(endpoint, body, request.signal, query)
  } finally {
    clearTimeout(timeout)
  }
}

export const fetchDay = (featured?: FeaturedChase): Promise<DayRsp> =>
  callWithTimeout<DayRsp>(
    Endpoint.Day,
    4000,
    undefined,
    featured
      ? `?${new URLSearchParams({featured: featured.courseId, ghost: featured.ghostId, rival: featured.rival})}`
      : '',
  )

// A timeout cannot tell us whether the server saved the run, so never retry it here.
export const postRun = (req: RunReq): Promise<RunRsp> =>
  callWithTimeout<RunRsp>(Endpoint.Run, 8000, req)
export const postShare = (req: ShareReq): Promise<ShareRsp> =>
  callWithTimeout<ShareRsp>(Endpoint.Share, 8000, req)
export const postJoin = (): Promise<JoinRsp> =>
  callWithTimeout<JoinRsp>(Endpoint.Join, 8000)

export const checkLayout = (layout: Layout): Promise<CheckCourseRsp> =>
  callWithTimeout<CheckCourseRsp>(Endpoint.CheckCourse, 8000, layout)
export const publishLayout = (layout: Layout): Promise<PublishCourseRsp> =>
  callWithTimeout<PublishCourseRsp>(Endpoint.PublishCourse, 12000, layout)
export const postChallenge = (
  chase: FeaturedChase,
): Promise<PublishCourseRsp> =>
  callWithTimeout<PublishCourseRsp>(Endpoint.PublishChallenge, 12000, chase)
