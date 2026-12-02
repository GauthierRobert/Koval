/** Flat page shape the UI works with. */
export interface PageResponse<T> {
  content: T[];
  totalElements: number;
  totalPages: number;
  number: number;
  size: number;
}

/** Spring Data `PagedModel` (pageSerializationMode = VIA_DTO): totals live under `page`. */
interface PagedModel<T> {
  content: T[];
  page?: { size: number; number: number; totalElements: number; totalPages: number };
}

/** Accepts either the nested Spring `PagedModel` or an already-flat page. */
export function toPageResponse<T>(raw: PagedModel<T> | PageResponse<T>): PageResponse<T> {
  const content = raw.content ?? [];
  if ('page' in raw && raw.page) {
    return { content, ...raw.page };
  }
  const flat = raw as PageResponse<T>;
  return {
    content,
    totalElements: flat.totalElements ?? content.length,
    totalPages: flat.totalPages ?? 1,
    number: flat.number ?? 0,
    size: flat.size ?? content.length,
  };
}
