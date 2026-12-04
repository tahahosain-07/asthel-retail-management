# Entity relationship diagram

```mermaid
erDiagram
    CATEGORIES ||--o{ PRODUCTS : classifies
    PRODUCTS ||--|| STOCK : tracks
    PRODUCTS ||--o{ DISCOUNTS : has
    PRODUCTS ||--o{ SALE_ITEMS : appears_in
    CUSTOMERS ||--o{ SALES : places
    EMPLOYEES ||--o{ SALES : processes
    SALES ||--o{ SALE_ITEMS : contains
    SALE_ITEMS ||--o{ RETURNS : receives
    RETURNS ||--|| RETURN_LOG : generates
```

A completed sale has at least one item. An open sale is an internal checkout state and may briefly have zero items. Application product creation provisions the stock row in the same transaction.
