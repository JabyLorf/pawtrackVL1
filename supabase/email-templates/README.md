# Sign-up and password-reset emails

Supabase sends these two emails itself, so they are set in the dashboard, not in code:

**Authentication → Emails → Templates**

| Template | Subject | Message body |
|---|---|---|
| Confirm signup | `Your PawTrack verification code` | paste `confirm-signup.html` |
| Reset password | `Reset your PawTrack password` | paste `reset-password.html` |

Both sign-ups (staff/website and Community) use the **Confirm signup** template. It shows a
Community welcome when the account was made from the Community page (`account_type` is set),
and greets the person by name (`display_name`).

`{{ .Token }}` is the 6-digit code and `{{ .Email }}` the address it is sent to; keep them as they are.
The other emails (donation thank-yous, inbox replies, admin alerts) are built in
`supabase/functions/notify-admin/index.ts` with the same design.
