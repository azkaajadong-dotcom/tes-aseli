export interface CollectedRoute {
  segments: string[];
  methods: string[];
}

export function collectRouteMethods(apiRoot?: string): CollectedRoute[];
