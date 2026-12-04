import { lazy, Suspense } from 'react'
import { Route, Routes, Navigate } from 'react-router-dom'
import Shell from './layouts/Shell'
import Catalog from './pages/Catalog'
import Inventory from './pages/Inventory'
import Checkout from './pages/Checkout'
import Returns from './pages/Returns'
import Reports from './pages/Reports'
import DataExplorer from './pages/DataExplorer'

const Dashboard = lazy(() => import('./pages/Dashboard'))

export default function App() {
  return <Routes><Route element={<Shell/>}>
    <Route index element={<Suspense fallback={<div className="state" role="status">Loading overview…</div>}><Dashboard/></Suspense>}/>
    <Route path="products" element={<Catalog key="products" resource="products"/>}/>
    <Route path="categories" element={<Catalog key="categories" resource="categories"/>}/>
    <Route path="customers" element={<Catalog key="customers" resource="customers"/>}/>
    <Route path="employees" element={<Catalog key="employees" resource="employees"/>}/>
    <Route path="discounts" element={<Catalog key="discounts" resource="discounts"/>}/>
    <Route path="inventory" element={<Inventory/>}/>
    <Route path="sales" element={<Checkout/>}/>
    <Route path="returns" element={<Returns/>}/>
    <Route path="reports" element={<Reports/>}/>
    <Route path="data-explorer" element={<DataExplorer/>}/>
    <Route path="*" element={<Navigate to="/" replace/>}/>
  </Route></Routes>
}
