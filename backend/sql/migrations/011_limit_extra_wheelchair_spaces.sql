-- Keep the configured virtual wheelchair row within its ten extra seat slots.
ALTER TABLE halls
  ADD CONSTRAINT halls_wheelchair_limit_range
  CHECK (wheelchair_limit IS NULL OR wheelchair_limit BETWEEN 0 AND 10);
