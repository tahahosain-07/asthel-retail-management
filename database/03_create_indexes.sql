CREATE INDEX products_category_ix ON products(category_id);
CREATE INDEX discounts_product_ix ON discounts(product_id, active, starts_on, ends_on);
CREATE INDEX sales_customer_ix ON sales(customer_id);
CREATE INDEX sales_employee_ix ON sales(employee_id);
CREATE INDEX sales_date_ix ON sales(sold_at);
CREATE INDEX item_product_ix ON sale_items(product_id);
CREATE INDEX returns_item_ix ON returns(sale_id, product_id);
CREATE INDEX return_log_item_ix ON return_log(sale_id, product_id);
