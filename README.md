# cohort-10-mern-19491-neha
Cohort 10 — MERN (NodeJS+ReactJS) assignment for Neha Shoaib

## Testing & Code Quality

### Unit tests

Backend (Mocha + Chai + Sinon):

```bash
cd backend
npm test
npm run test:coverage   # writes backend/coverage/lcov.info
```

Frontend (Jest + React Testing Library):

```bash
cd frontend
npm test
npm run test:coverage   # writes frontend/coverage/lcov.info
```

### SonarQube (local)

1. Start SonarQube:

   ```bash
   docker run -d --name sonarqube -p 9000:9000 sonarqube:community
   ```

2. Open http://localhost:9000 and log in with `admin` / `admin` (you will be asked to change the password).
3. Create a local project with the key `noted-notes-app`, then generate a token for it.
4. Run both coverage commands (see above).
5. From the repo root, run the scanner. The settings are in `sonar-project.properties`:

   ```bash
   npx @sonar/scan -Dsonar.host.url=http://localhost:9000 -Dsonar.token=<YOUR_TOKEN>
   ```

   On PowerShell, put the token in an environment variable instead of pasting it into the command:

   ```powershell
   $env:SONAR_TOKEN = "<YOUR_TOKEN>"
   npx @sonar/scan "-Dsonar.host.url=http://localhost:9000" "-Dsonar.token=$env:SONAR_TOKEN"
   ```

Never commit the token.

**Rules:** we use the built-in **Sonar way** quality profile for JavaScript/TypeScript. To customize it, go to **Quality Profiles**, copy "Sonar way", adjust the rules in the copy, and set the copy as the default.
