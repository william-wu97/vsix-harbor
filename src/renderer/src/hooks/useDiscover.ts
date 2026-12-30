import { useCallback, useEffect, useRef, useState } from 'react'
import type { ExtensionSummary, MarketplaceSource, SortKey } from '@shared/types'
import { DEFAULT_SOURCE } from '@shared/sources'
import { parseMarketplaceTarget } from '@shared/target'
import { cleanErrorMessage } from '../lib/ui'

export type DiscoverStatus = 'loading' | 'loading-more' | 'ready' | 'error'

const PAGE_SIZE = 24
const DEBOUNCE_MS = 360

export function useDiscover(source: MarketplaceSource = DEFAULT_SOURCE) {
  const [query, setQueryState] = useState('')
  const [sort, setSortState] = useState<SortKey>('installs')
  const [items, setItems] = useState<ExtensionSummary[]>([])
  const [total, setTotal] = useState(0)
  const [page, setPage] = useState(0)
  const [hasMore, setHasMore] = useState(false)
  const [status, setStatus] = useState<DiscoverStatus>('loading')
  const [error, setError] = useState<string | null>(null)
  const [loadMoreError, setLoadMoreError] = useState<string | null>(null)
  const [submittedQuery, setSubmittedQuery] = useState('')
  const [bypassDirect, setBypassDirect] = useState<string | null>(null)

  const requestSeq = useRef(0)
  const debounceRef = useRef<number | null>(null)
  const firstRunRef = useRef(true)
  const queryRef = useRef(query)
  const sortRef = useRef(sort)
  const lastSortRef = useRef(sort)
  const sourceRef = useRef(source)
  const lastSourceRef = useRef(source)
  const bypassDirectRef = useRef<string | null>(null)
  queryRef.current = query
  sortRef.current = sort
  sourceRef.current = source

  const clearDebounce = useCallback(() => {
    if (debounceRef.current !== null) {
      window.clearTimeout(debounceRef.current)
      debounceRef.current = null
    }
  }, [])

  const executeSearch = useCallback(
    async (searchQuery: string, searchSort: SortKey, append: boolean, targetPage: number) => {
      const seq = ++requestSeq.current
      if (append) {
        setStatus('loading-more')
        setLoadMoreError(null)
      } else {
        setStatus('loading')
        setItems([])
        setTotal(0)
        setPage(0)
        setHasMore(false)
        setError(null)
        setLoadMoreError(null)
        setSubmittedQuery(searchQuery)
      }

      try {
        const response = await window.vsixHarbor.marketplace.search({
          source: sourceRef.current,
          query: searchQuery,
          sort: searchSort,
          page: targetPage,
          pageSize: PAGE_SIZE
        })
        if (seq !== requestSeq.current) return

        if (append) {
          setItems((previous) => {
            const seen = new Set(previous.map((item) => item.id))
            const merged = [...previous]
            for (const item of response.items) {
              if (!seen.has(item.id)) {
                seen.add(item.id)
                merged.push(item)
              }
            }
            return merged
          })
        } else {
          setItems(response.items)
        }
        setTotal(response.total)
        setPage(response.page)
        setHasMore(response.hasMore)
        setStatus('ready')
        setError(null)
        setLoadMoreError(null)
      } catch (caught) {
        if (seq !== requestSeq.current) return
        const message = cleanErrorMessage(caught)
        if (append) {
          setStatus('ready')
          setLoadMoreError(message)
        } else {
          setItems([])
          setTotal(0)
          setPage(0)
          setHasMore(false)
          setError(message)
          setStatus('error')
        }
      }
    },
    []
  )

  useEffect(() => {
    clearDebounce()
    requestSeq.current += 1
    const trimmed = query.trim()
    const sortChanged = lastSortRef.current !== sort
    lastSortRef.current = sort
    const sourceChanged = lastSourceRef.current !== source
    lastSourceRef.current = source
    if (sourceChanged) {
      bypassDirectRef.current = null
      setBypassDirect(null)
      setItems([])
      setTotal(0)
      setPage(0)
      setHasMore(false)
      setError(null)
      setLoadMoreError(null)
      setStatus('loading')
    }
    if (parseMarketplaceTarget(query, source) && bypassDirectRef.current !== trimmed) {
      firstRunRef.current = false
      setItems([])
      setTotal(0)
      setPage(0)
      setHasMore(false)
      setError(null)
      setLoadMoreError(null)
      setStatus('ready')
      setSubmittedQuery(trimmed)
      return
    }

    const delay = firstRunRef.current || sortChanged || sourceChanged ? 0 : DEBOUNCE_MS
    firstRunRef.current = false
    debounceRef.current = window.setTimeout(() => {
      debounceRef.current = null
      void executeSearch(trimmed, sort, false, 1)
    }, delay)
    return clearDebounce
  }, [query, sort, source, executeSearch, clearDebounce])

  const setQuery = useCallback((next: string) => {
    const previous = queryRef.current
    queryRef.current = next
    bypassDirectRef.current = null
    setBypassDirect(null)
    const wasEmpty = previous.trim().length === 0
    const isEmpty = next.trim().length === 0
    if (wasEmpty && !isEmpty) {
      setSortState((current) => (current === 'updated' ? 'updated' : 'relevance'))
    } else if (!wasEmpty && isEmpty) {
      setSortState((current) => (current === 'relevance' ? 'installs' : current))
    }
    setQueryState(next)
  }, [])

  const setSort = useCallback((next: SortKey) => {
    sortRef.current = next
    setSortState(next)
  }, [])

  const submitNow = useCallback(() => {
    clearDebounce()
    const trimmed = queryRef.current.trim()
    void executeSearch(trimmed, sortRef.current, false, 1)
  }, [clearDebounce, executeSearch])

  const searchAsText = useCallback(() => {
    clearDebounce()
    const trimmed = queryRef.current.trim()
    bypassDirectRef.current = trimmed
    setBypassDirect(trimmed)
    void executeSearch(trimmed, sortRef.current, false, 1)
  }, [clearDebounce, executeSearch])

  const loadMore = useCallback(() => {
    if (!hasMore || status !== 'ready' || debounceRef.current !== null) return
    void executeSearch(submittedQuery, sort, true, page + 1)
  }, [hasMore, status, submittedQuery, sort, page, executeSearch])

  const retry = useCallback(() => {
    clearDebounce()
    void executeSearch(queryRef.current.trim(), sortRef.current, false, 1)
  }, [clearDebounce, executeSearch])

  const clearQuery = useCallback(() => {
    setQuery('')
  }, [setQuery])

  const parsedTarget = parseMarketplaceTarget(query, source)
  const directTarget =
    parsedTarget && bypassDirect !== query.trim() ? parsedTarget : null

  return {
    query,
    sort,
    submittedQuery,
    items,
    total,
    page,
    hasMore,
    status,
    error,
    loadMoreError,
    directTarget,
    setQuery,
    setSort,
    submitNow,
    searchAsText,
    loadMore,
    retry,
    clearQuery
  }
}

export type DiscoverController = ReturnType<typeof useDiscover>
