import type {
  ChangelogRequest,
  ExtensionDetail,
  ExtensionRequest,
  ExtensionVersionInfo,
  MarketplaceSource,
  SearchRequest,
  SearchResponse,
  VersionRequest
} from '../shared/types'
import { normalizeSource } from '../shared/sources'
import { MarketplaceService } from './marketplace'
import { OpenVsxService } from './openvsx'

type ExtensionProvider = MarketplaceService | OpenVsxService

/**
 * Routes extension operations to the selected registry. Each service keeps its own
 * caches, so results from the official Marketplace and Open VSX never collide.
 */
export class ExtensionRegistry {
  constructor(
    private readonly marketplace: MarketplaceService,
    private readonly openVsx: OpenVsxService
  ) {}

  private provider(source: MarketplaceSource): ExtensionProvider {
    return normalizeSource(source) === 'openvsx' ? this.openVsx : this.marketplace
  }

  search(request: SearchRequest): Promise<SearchResponse> {
    const source = normalizeSource(request?.source)
    const input: SearchRequest = {
      ...(request && typeof request === 'object' ? request : ({} as SearchRequest)),
      source
    }
    return this.provider(source).search(input)
  }

  getExtension(request: ExtensionRequest): Promise<ExtensionDetail> {
    const source = normalizeSource(request?.source)
    if (!request || typeof request !== 'object' || typeof request.extensionId !== 'string') {
      return Promise.reject(new Error('扩展标识格式不正确，应为 publisher.extension'))
    }
    return this.provider(source).getExtension(request.extensionId, {
      refresh: request.refresh === true
    })
  }

  getVersionVariants(request: VersionRequest): Promise<ExtensionVersionInfo[]> {
    const source = normalizeSource(request?.source)
    if (
      !request ||
      typeof request !== 'object' ||
      typeof request.extensionId !== 'string' ||
      typeof request.version !== 'string'
    ) {
      return Promise.reject(new Error('扩展版本参数不正确'))
    }
    return this.provider(source).getVersionVariants(request.extensionId, request.version)
  }

  getChangelog(request: ChangelogRequest): Promise<string | null> {
    const source = normalizeSource(request?.source)
    if (!request || typeof request !== 'object' || typeof request.extensionId !== 'string') {
      return Promise.reject(new Error('参数错误'))
    }
    return this.provider(source).getChangelog({ ...request, source })
  }
}
