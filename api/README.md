# Hub functions (Vercel)

## Team task reminders: `GET /api/reminders?kind=tasks`

Returns each team member's morning reminder (overdue tasks, due today, due tomorrow, India time)
for n8n to send on WhatsApp. It only reads the hub's records and sends nothing itself.

- Header `x-reminders-secret` must match `REMINDERS_SECRET` (24+ characters) in Vercel.
- `FIREBASE_SERVICE_ACCOUNT` in Vercel holds the JSON key of a Google Cloud service account that has only
  the **Cloud Datastore Viewer** role on the `sayitsocial-calendar` project, so it can read but not change records.
- `&only=<email>` builds one person's reminder only (use it for the first real test).
- `&at=YYYY-MM-DD` builds the reminders as if it were that day.
- Who gets one: team members with a WhatsApp number on the Team page and "Send the morning reminder" ticked,
  who have an open task overdue, due today or due tomorrow. Everyone else is listed under `skipped` with the reason.

The n8n workflow "SIS - Team task reminders" calls this Monday to Saturday at 9:30 AM and sends the
WhatsApp template `team_task_reminder` (Utility, English) with the four values in `params`:

```
Hi {{1}}, here are your Say It Social hub tasks for today.

Overdue: {{2}}
Due today: {{3}}
Due tomorrow: {{4}}

Please update them in the hub once they're done.
```
Button: Visit website, "Open my tasks", https://sis-content-calendar.sayitsocial.digital/app/tasks

WhatsApp values can't hold line breaks, so each list is one line separated by semicolons, and long lists
end with "and N more".

Test the logic without any keys: `node api/_lib/taskDigest.test.cjs`.
