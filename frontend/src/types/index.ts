export type Role = 'buyer' | 'seller' | 'admin';
export type Person = { id: number; name: string; phone: string | null; bio: string | null; role: Role };
export type User = Person & {
  email: string;
  enabled: boolean;
  created_at: string;
  last_seen: string | null;
};
export type Status = 'pending' | 'published' | 'rejected' | 'inactive';
export type Item = {
  id: number;
  title: string;
  rooms: number;
  area: number;
  price: number;
  floor: number | null;
  floors: number | null;
  year: number | null;
  district: string | null;
  microdistrict: string | null;
  lat: number | null;
  lon: number | null;
  cover: string | null;
  source: 'csv' | 'seller';
  seller_id: number | null;
  address: string | null;
  favorite: boolean;
  outside: boolean;
  inconsistent: boolean;
  created_at: string;
  status: Status;
  revision: number;
  note?: string;
  views?: number;
  likes?: number;
  inquiries?: number;
};
export type Detail = Item & {
  images: { id: number; url: string }[];
  seller: Person | null;
  description: string | null;
  building: string | null;
  renovation: string | null;
  furniture: string | null;
  bathroom: string | null;
  mortgage: string | null;
  complex_code: string | null;
  dorm: string | null;
  similar: Item[];
  market: Market;
  line?: number;
  original?: Record<string, string>;
  issues?: string[];
};
export type Page<T> = {
  items: T[];
  page: number;
  total: number;
  size: number;
  sources?: { csv: number; seller: number };
};
export type SourceInfo = { name: string; exported: string | null; imported: string | null };
/** A flat's price per m² against the median of its district (archived offers only). */
export type Market = {
  ppm: number | null;
  district: string | null;
  median: number | null;
  count: number;
  deviation: number | null;
  status: 'below' | 'above' | 'level' | 'insufficient';
  reason: 'unknown_district' | 'invalid_record' | 'small_sample' | null;
  own_source: 'csv' | 'seller';
  source: SourceInfo;
  min_sample: number;
};
export type NearbyKind = 'school' | 'kindergarten' | 'shop' | 'park' | 'mall' | 'theatre' | 'museum';
export type Nearby = {
  radius: number;
  groups: Record<NearbyKind, { count: number; nearest: { names?: Record<string, string | null>; name?: string | null; distance: number }[] }>;
  fetched_at: string;
  stale?: boolean;
};
export type CompareItem = Item & { market: Market; nearby: Nearby | null };
export type CompareResult = { items: CompareItem[]; missing: number[]; source: SourceInfo };
export type DistrictStat = {
  district: string;
  median: number | null;
  count: number;
  bands: number[];
  sellers: number;
  p25?: number;
  p75?: number;
};
export type DistrictTable = {
  districts: DistrictStat[];
  excluded: number;
  edges: number[];
  min_sample: number;
  source: SourceInfo;
};
export type Budget = {
  districts: { district: string | null; csv: number; seller: number }[];
  similar: {
    district: string;
    rooms: number | null;
    area_min: number | null;
    area_max: number | null;
    ppm: number | null;
    price: number | null;
    count: number;
    within_budget: number;
    district_median: number | null;
    min_sample: number;
  } | null;
  source: SourceInfo;
};
export type Filters = Record<string, string>;
export type Options = {
  notice: string | null;
  support_email: string | null;
  available_rooms: number[];
  districts: string[];
  microdistricts: [string | null, string][];
  buildings: string[];
  renovations: string[];
};
export type Point = [number, number];
export type MarkerRow = [number, number, number, number, number, number, number];
export type Inquiry = {
  id: number;
  title: string;
  property_id: number;
  message: string;
  reply: string | null;
  incoming: boolean;
  author: string;
  status: 'new' | 'answered' | 'closed';
  created_at: string;
};
export type Rollup = Record<string, number>;
export type Series = Record<string, [number | string, number][]>;
export type Overview = { charts: Series } & Record<string, unknown>;
export type Report = {
  id: number;
  status: string;
  message: string;
  author: string;
  property_id: number | null;
  created_at: string;
};
export type Log = {
  id: number;
  name: string;
  actor: number;
  role: Role;
  action: string;
  target: string;
  created_at: string;
};
export type ChatMessage = {
  id: number;
  mine: boolean;
  text: string | null;
  deleted: boolean;
  edited?: boolean;
  created_at: string;
};
export type ChatSummary = {
  id: number;
  property_id: number | null;
  title: string;
  cover: string | null;
  role: 'buyer' | 'seller';
  peer: string | null;
  last: ChatMessage | null;
  unread: number;
  updated_at: string;
};
export type ChatThread = {
  chat: ChatSummary;
  peer_read_id: number;
  peer_seen: string | null;
  peer_online: boolean;
  now: string;
  messages: ChatMessage[];
};
export type AdminChat = {
  id: number;
  property_id: number | null;
  title: string;
  status: string | null;
  buyer: string;
  buyer_email: string;
  seller: string;
  seller_email: string;
  messages: number;
  created_at: string;
  updated_at: string;
};
