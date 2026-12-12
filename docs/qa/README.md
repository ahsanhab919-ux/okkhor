# QA

Testing-surface documentation for the QA environment (`stg`).

## Current Files

- `credentials.md` - verified QA sign-in fixtures for every role category (super admin, admin, free
  user, paid user, scholar), their password sources, and the credentials audit command

## Usage Rule

Fixture addresses, password sources, and sign-in expectations must be recorded in `credentials.md`
rather than only in chat or memory, so the QA team has one authoritative, verifiable reference. Never
write a password value here — reference the Doppler key.
