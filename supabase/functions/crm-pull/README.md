# crm-pull (Edge Function)

Read-only, admin-only proxy: logs in to the CRM with the CRM_USER / CRM_PASS secrets, reads the Territory visits and GPS reports, returns their HTML.
The Hub page "Upload visits > Pull from CRM" parses that HTML with the same code as a manual file upload.

Secrets (Supabase > Edge Functions > Secrets, never in chat or git): CRM_USER, CRM_PASS. Optional: CRM_ATYPE (default admin), CRM_BASE_URL.
Deploy: dashboard > Edge Functions > Deploy a new function > name `crm-pull` > paste index.ts (keep "Verify JWT" on).
