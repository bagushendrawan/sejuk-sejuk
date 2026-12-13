> Schema: `company_service` in the current workspace. The receipt and attachment caption columns are part of a local migration that has not yet been applied to production.

![Company service schema](ERD_Main.png)

## Table `companies`

### Columns

| Name | Type | Constraints |
|------|------|-------------|
| `id` | `varchar` | Primary |
| `name` | `varchar` |  |
| `description` | `text` |  Nullable |
| `created_at` | `timestamptz` |  |
| `updated_at` | `timestamptz` |  |

## Table `branches`

### Columns

| Name | Type | Constraints |
|------|------|-------------|
| `id` | `varchar` | Primary |
| `company_id` | `varchar` |  |
| `name` | `varchar` |  |
| `address` | `text` |  |
| `latitude` | `float8` |  Nullable |
| `longitude` | `float8` |  Nullable |
| `state` | `varchar` |  Nullable |
| `district` | `varchar` |  Nullable |
| `created_at` | `timestamptz` |  |
| `updated_at` | `timestamptz` |  |

## Table `users`

### Columns

| Name | Type | Constraints |
|------|------|-------------|
| `id` | `varchar` | Primary |
| `branch_id` | `varchar` |  Nullable |
| `name` | `varchar` |  |
| `email` | `varchar` |  Unique |
| `phone` | `varchar` |  Nullable |
| `role` | `user_role` |  |
| `status` | `user_status` |  |
| `created_at` | `timestamptz` |  |
| `updated_at` | `timestamptz` |  |
| `password_hash` | `text` |  |
| `company_id` | `varchar` |  |

## Table `customers`

### Columns

| Name | Type | Constraints |
|------|------|-------------|
| `id` | `varchar` | Primary |
| `company_id` | `varchar` |  |
| `name` | `varchar` |  |
| `phone` | `varchar` |  |
| `address` | `text` |  Nullable |
| `created_by` | `varchar` |  |
| `created_at` | `timestamptz` |  |
| `updated_at` | `timestamptz` |  |

## Table `orders`

### Columns

| Name | Type | Constraints |
|------|------|-------------|
| `id` | `varchar` | Primary |
| `order_no` | `varchar` |  Unique |
| `branch_id` | `varchar` |  |
| `created_by` | `varchar` |  |
| `current_version_id` | `varchar` |  |
| `status` | `order_status` |  |
| `completed_at` | `timestamptz` |  Nullable |
| `reviewed_by` | `varchar` |  Nullable |
| `reviewed_at` | `timestamptz` |  Nullable |
| `closed_at` | `timestamptz` |  Nullable |
| `created_at` | `timestamptz` |  |
| `updated_at` | `timestamptz` |  |

## Table `order_versions`

### Columns

| Name | Type | Constraints |
|------|------|-------------|
| `id` | `varchar` | Primary |
| `order_id` | `varchar` |  |
| `version` | `int4` |  |
| `customer_id` | `varchar` |  |
| `customer_name` | `varchar` |  |
| `customer_phone` | `varchar` |  |
| `service_address` | `text` |  |
| `latitude` | `float8` |  Nullable |
| `longitude` | `float8` |  Nullable |
| `problem_description` | `text` |  |
| `service_type` | `varchar` |  |
| `quoted_price` | `numeric` |  |
| `admin_notes` | `text` |  Nullable |
| `scheduled_at` | `timestamptz` |  Nullable |
| `due_at` | `timestamptz` |  Nullable |
| `created_by` | `varchar` |  |
| `change_reason` | `text` |  Nullable |
| `created_at` | `timestamptz` |  |

## Table `assignments`

### Columns

| Name | Type | Constraints |
|------|------|-------------|
| `id` | `varchar` | Primary |
| `order_id` | `varchar` |  |
| `assigned_version_id` | `varchar` |  |
| `accepted_version_id` | `varchar` |  Nullable |
| `technician_id` | `varchar` |  |
| `assigned_by` | `varchar` |  |
| `status` | `assignment_status` |  |
| `assigned_at` | `timestamptz` |  |
| `acknowledged_at` | `timestamptz` |  Nullable |
| `departed_at` | `timestamptz` |  Nullable |
| `started_at` | `timestamptz` |  Nullable |
| `completed_at` | `timestamptz` |  Nullable |
| `ended_at` | `timestamptz` |  Nullable |
| `end_reason` | `text` |  Nullable |

## Table `reports`

### Columns

| Name | Type | Constraints |
|------|------|-------------|
| `id` | `varchar` | Primary |
| `order_id` | `varchar` |  |
| `order_version_id` | `varchar` |  |
| `assignment_id` | `varchar` |  |
| `technician_id` | `varchar` |  |
| `technician_name` | `varchar` |  |
| `version` | `int4` |  |
| `work_done` | `text` |  |
| `quoted_price` | `numeric` |  |
| `extra_charges` | `numeric` |  |
| `extra_charges_description` | `text` |  Nullable |
| `final_amount` | `numeric` |  Nullable |
| `remarks` | `text` |  Nullable |
| `submitted_at` | `timestamptz` |  |
| `revision_reason` | `text` |  Nullable |

## Table `payments`

### Columns

| Name | Type | Constraints |
|------|------|-------------|
| `id` | `varchar` | Primary |
| `report_id` | `varchar` |  |
| `received_by` | `varchar` |  |
| `amount` | `numeric` |  |
| `payment_method` | `payment_method` |  |
| `receipt_url` | `text` |  Nullable |
| `receipt_caption` | `text` |  Nullable |
| `remarks` | `text` |  Nullable |
| `created_at` | `timestamptz` |  |

## Table `report_attachments`

### Columns

| Name | Type | Constraints |
|------|------|-------------|
| `id` | `varchar` | Primary |
| `report_id` | `varchar` |  |
| `document_url` | `text` |  |
| `file_name` | `text` |  |
| `caption` | `text` |  Nullable |
| `mime_type` | `varchar` |  |
| `file_size` | `int8` |  |
| `created_at` | `timestamptz` |  |

## Table `audit_logs`

### Columns

| Name | Type | Constraints |
|------|------|-------------|
| `id` | `varchar` | Primary |
| `company_id` | `varchar` |  |
| `actor_id` | `varchar` |  Nullable |
| `actor_type` | `varchar` |  |
| `action` | `varchar` |  |
| `entity_type` | `varchar` |  |
| `entity_id` | `varchar` |  Nullable |
| `order_id` | `varchar` |  Nullable |
| `old_data` | `jsonb` |  Nullable |
| `new_data` | `jsonb` |  Nullable |
| `metadata` | `jsonb` |  Nullable |
| `description` | `text` |  Nullable |
| `created_at` | `timestamptz` |  |

## Table `manager_reviews`

### Columns

| Name | Type | Constraints |
|------|------|-------------|
| `id` | `varchar` | Primary |
| `report_id` | `varchar` |  |
| `manager_id` | `varchar` |  |
| `status` | `varchar` |  |
| `remarks` | `text` |  Nullable |
| `created_at` | `timestamptz` |  |

## Table `customer_feedback`

### Columns

| Name | Type | Constraints |
|------|------|-------------|
| `id` | `varchar` | Primary |
| `order_id` | `varchar` |  Unique |
| `customer_id` | `varchar` |  |
| `score` | `int2` |  |
| `remarks` | `text` |  Nullable |
| `created_at` | `timestamptz` |  |

## Custom Types / Enums

### `user_role`

`admin` | `technician` | `manager`

### `user_status`

`active` | `inactive` | `suspended`

### `order_status`

`new` | `assigned` | `in_progress` | `job_done` | `reviewed` | `closed` | `cancelled` | `postponed`

### `assignment_status`

`assigned` | `in_progress` | `completed` | `cancelled`

### `payment_method`

`cash` | `bank_transfer` | `e_wallet` | `other`

## AI service schema

![AI service schema tables and relationships](ERD_ai_service_saved_data.png)

## AI analytics schema

![AI analytics views and their source relations](ERD_ai_analytics_LLM_Tools.png)

These views provide company-scoped data to the AI query assistant. They are derived from the operational and AI service tables; they are not tables with foreign key constraints.

| View | Purpose | Columns |
|------|---------|---------|
| `v_assignments` | Assignment history and duration | `company_id`, `assignment_id`, `order_id`, `order_no`, `technician_id`, `technician_name`, `branch_id`, `branch_name`, `service_type`, `assignment_status`, `assigned_at`, `started_at`, `completed_at`, `ended_at`, `duration_minutes`, `is_active` |
| `v_jobs` | Orders with their latest report, payment totals, and attachment counts | `company_id`, `order_id`, `order_no`, `order_status`, `service_type`, `branch_id`, `branch_name`, `technician_id`, `technician_name`, `quoted_price`, `extra_charges`, `final_amount`, `total_paid`, `payment_status`, `created_at`, `assigned_at`, `started_at`, `completed_at`, `duration_minutes`, `photo_count`, `attachment_count` |
| `v_technicians` | Technician roster and current workload | `company_id`, `technician_id`, `technician_name`, `branch_id`, `branch_name`, `status`, `branch_latitude`, `branch_longitude`, `current_assigned_jobs`, `current_in_progress_jobs` |
| `v_payments` | Recorded payments with order and technician details | `company_id`, `payment_id`, `order_id`, `order_no`, `report_id`, `technician_id`, `technician_name`, `branch_id`, `branch_name`, `service_type`, `payment_method`, `payment_amount`, `payment_date` |
| `v_reviews` | Customer feedback associated with jobs | `company_id`, `review_id`, `order_id`, `order_no`, `technician_id`, `technician_name`, `branch_id`, `branch_name`, `service_type`, `customer_rating`, `reviewed_at` |
| `v_workflow_alerts` | Findings from the latest successful analysis of the current report revision | `company_id`, `alert_id`, `order_id`, `order_no`, `report_id`, `type`, `severity`, `review_status`, `created_at` |

