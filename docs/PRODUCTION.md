# Production database: MongoDB Atlas

The production Compose stack no longer starts MongoDB. It reads all application
configuration from `apps/backend/.env`, which is ignored by Git.

## Create and configure Atlas

1. In MongoDB Atlas, create a production project and cluster. Create a dedicated
   database user with only `readWrite` access to the `nestwell` database.
2. Under **Network Access**, allow the public egress IP address of the server
   running Docker. Do not use `0.0.0.0/0` except as a short, temporary diagnostic.
3. Copy the **Drivers / Node.js** connection string from Atlas. Replace the user,
   password, and cluster placeholders in `apps/backend/.env`. If the password has
   special characters, URL-encode it.
4. Create `apps/backend/.env` on the production host with the app's required
   settings. Generate independent values for `JWT_SECRET` and
   `JWT_REFRESH_SECRET`, set your public frontend URL in `CORS_ORIGIN`, and keep
   `COOKIE_SECURE=true` behind HTTPS.
5. Start or update the stack. `--remove-orphans` removes the old MongoDB
   container from this Compose project after the migration:

   ```bash
   docker compose -f docker-compose.prod.yml up -d --build --remove-orphans
   ```

## Connection example

```dotenv
MONGO_URI=mongodb+srv://nestwell_app:URL_ENCODED_PASSWORD@cluster0.example.mongodb.net/nestwell?retryWrites=true&w=majority
```

Use the `mongodb+srv://` connection string supplied by Atlas; do not retain the
old Docker-only `replicaSet=rs0` or `directConnection=true` query options.

## Removing notification data

The notification feature removal does not delete database data automatically.
Deploy the updated frontend and backend first so reminder delivery and the
notification APIs are no longer active. Take an Atlas snapshot before cleaning
data.

Run the cleanup command once without arguments to inspect the target database
and counts. It only deletes notification settings/subscriptions and unsets the
`reminders` and `notifiedOccurrences` fields on events; it does not delete events
or any other application data:

```bash
pnpm --filter backend cleanup:notification-data
```

After confirming the database name and reviewing the dry-run counts, apply the
cleanup by passing that exact database name:

```bash
pnpm --filter backend cleanup:notification-data -- --apply --confirm-db=<database-name>
```

`MONGO_URI` must be supplied through the execution environment. The command
does not load the app's `.env`, does not print the URI, and refuses to modify
data unless the confirmation name matches the connected database. Remove the
old `CALLMEBOT_API_KEY`, `WEB_PUSH_VAPID_PUBLIC`, `WEB_PUSH_VAPID_PRIVATE`, and
`WEB_PUSH_CONTACT` variables from the production environment after deployment.
The app unregisters its legacy push worker and subscription when a user next
opens it. Browser-level notification permission cannot be revoked remotely;
users can remove that permission in their browser's site settings.

## Token expiration

Set these independently in `apps/backend/.env`; the access and refresh cookies
automatically use the same expiration as their JWTs:

```dotenv
JWT_ACCESS_TOKEN_EXPIRES_IN=15m
JWT_REFRESH_TOKEN_EXPIRES_IN=30d
```

Supported units are `ms`, `s`, `m`, `h`, `d`, and `w` (for example, `30m`, `8h`,
or `14d`). The refresh token uses a sliding expiration: each successful refresh
renews its configured lifetime, so users remain signed in while using the app.
The session expires after the refresh lifetime without activity. The frontend
uses the token lifetimes returned by the API to refresh before either token
expires. Restart the `app` container after changing either value.

## Remove Docker resources

Atlas data is external and none of these commands delete it.

To remove only this application's production containers, Redis volume, and
images, run from the project root:

```bash
docker compose -f docker-compose.prod.yml down --volumes --rmi all --remove-orphans
```

To delete **every** Docker container, volume, and image on the server (including
unrelated applications), run these commands. This is irreversible:

```bash
docker ps -aq | xargs -r docker rm -f
docker volume ls -q | xargs -r docker volume rm
docker image ls -aq | sort -u | xargs -r docker image rm -f
docker network prune -f
```

## Before going live

- Confirm the Atlas cluster can be reached from the server IP and that the
  database user is scoped only to this application database.
- Store the real `.env` in your deployment secret manager or securely on the
  server; never commit it.
- The API is currently bound to `127.0.0.1:3000`, so place a TLS reverse proxy
  (such as Nginx or Caddy) in front of it before exposing the application.
