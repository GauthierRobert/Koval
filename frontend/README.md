# TrainingPlannerFrontend

This project was generated using [Angular CLI](https://github.com/angular/angular-cli) version 21.1.2.

## Development server

To start a local development server, run:

```bash
ng serve
```

Once the server is running, open your browser and navigate to `http://localhost:4200/`. The application will automatically reload whenever you modify any of the source files.

## Code scaffolding

Angular CLI includes powerful code scaffolding tools. To generate a new component, run:

```bash
ng generate component component-name
```

For a complete list of available schematics (such as `components`, `directives`, or `pipes`), run:

```bash
ng generate --help
```

## Building

To build the project run:

```bash
ng build
```

This will compile your project and store the build artifacts in the `dist/` directory. By default, the production build optimizes your application for performance and speed.

## Running unit tests

To execute unit tests with the [Vitest](https://vitest.dev/) test runner, use the following command:

```bash
ng test
```

## Running end-to-end tests

For end-to-end (e2e) testing, run:

```bash
ng e2e
```

Angular CLI does not come with an end-to-end testing framework by default. You can choose one that suits your needs.

## Production

The app runs in the GCP project `koval-prod` (region `europe-west1`) on Google's default URLs:

| Part | URL |
|---|---|
| Frontend (Firebase Hosting) | https://koval-prod.web.app |
| Backend API (Cloud Run `training-planner-backend`) | https://training-planner-backend-111644463684.europe-west1.run.app |

The production build bakes the backend URL in through `API_URL` (read by `scripts/set-env.js`; without it the build falls back to `https://api.koval-sky.com`, which is not in use):

```bash
API_URL=https://training-planner-backend-111644463684.europe-west1.run.app npm run build
```

Provider OAuth redirects point at `https://koval-prod.web.app/auth/<provider>/callback`, and webhooks at `<backend URL>/api/integration/<provider>/webhook`.

## Additional Resources

For more information on using the Angular CLI, including detailed command references, visit the [Angular CLI Overview and Command Reference](https://angular.dev/tools/cli) page.
