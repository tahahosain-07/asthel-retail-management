export type Scalar = string | number | null
export type Row = Record<string, Scalar>
export type Receipt = Row & { items: Row[] }
export type Report = { id: string; title: string; description: string; sql: string }
export type ReportResult = Report & { rows: Row[]; count: number }
export type DashboardData = {
  metrics: Row; trend: Row[]; departments: Row[]; top_products: Row[];
  recent: Row[]; low_stock: Row[];
}
