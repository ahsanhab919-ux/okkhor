// src/modules/gateway/application/edge-filters.ts
import type { EdgeFilter } from "../domain/edge-filter";
import { accessLogFilter } from "../filters/access-log-filter";
import { authGateFilter } from "../filters/auth-gate-filter";
import { cacheStatusFilter } from "../filters/cache-status-filter";
import { csrfFilter } from "../filters/csrf-filter";
import { legacyFacetFilter } from "../filters/legacy-facet-filter";
import { localeRewriteFilter } from "../filters/locale-rewrite-filter";
import { requestContextFilter } from "../filters/request-context-filter";
import { securityHeadersFilter } from "../filters/security-headers-filter";
import { sessionRefreshFilter } from "../filters/session-refresh-filter";
import { trustedEdgeFilter } from "../filters/trusted-edge-filter";

/**
 * The edge filter catalog. `name`/`phase`/`order` are load-bearing (the parity suite and the
 * catalog-order assertion pin them); array position is documentation only — the pipeline sorts by
 * `order`.
 */
export const EDGE_FILTERS: readonly EdgeFilter[] = [
  requestContextFilter,
  trustedEdgeFilter,
  csrfFilter,
  sessionRefreshFilter,
  authGateFilter,
  legacyFacetFilter,
  localeRewriteFilter,
  securityHeadersFilter,
  cacheStatusFilter,
  accessLogFilter,
];
