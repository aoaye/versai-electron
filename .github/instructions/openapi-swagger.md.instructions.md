---
description: OpenAPI and Swagger documentation standards for backend API contracts.
---

# OpenAPI / Swagger Documentation

## API Documentation Standards

- Document all backend API endpoints using OpenAPI/Swagger definitions.
- Keep API contracts synchronized with implementation by generating docs from code or validating definitions against the codebase.
- Include request parameters, request bodies, response schemas, and error responses for each route.
- Use DTOs and schemas to define types consistently across code and documentation.
- Provide examples for common request/response payloads where helpful.
- Maintain concise descriptions for endpoints, parameters, headers, and security schemes.

## Developer Workflow

- Update OpenAPI docs as part of any API change, including request/response shape updates and new endpoints.
- Review docs during code reviews to ensure API contract accuracy.
- Expose a swagger UI or docs endpoint for local development and internal testing when appropriate.
- Use the docs as a reference for frontend integration, API clients, and QA testing.

## CI / Validation

- Validate OpenAPI definitions in CI to catch schema drift or invalid docs early.
- Include contract checks against backend models or route metadata if supported by the stack.
- Verify Swagger/Redoc build output as part of CI for production-ready documentation.

## API Quality

- Prefer stable, versioned API routes when making breaking changes.
- Document authentication and authorization requirements clearly.
- Keep API naming consistent and domain-focused.
- Avoid exposing internal implementation details in public docs.
- Ensure error responses are documented and meaningful for clients.
