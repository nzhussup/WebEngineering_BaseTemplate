# Playground 6 - Theory answers

## Task 1 – Users and password storage

Encryption is reversible with a key. Password verification only needs to check a guess, so we store a one-way hash. A random salt makes identical passwords produce different hashes and prevents reuse of precomputed guesses. Argon2id's work factor makes every guess cost time and memory, even when someone steals the database.

Long passphrases are easier to remember than forced mixtures of character types, which often lead to predictable substitutions. This exercise uses a 12-character minimum. Current NIST guidance requires 15 for a password used as the only factor. [NIST SP 800-63B-4](https://pages.nist.gov/800-63-4/sp800-63b.html)

A 409 tells someone why registration failed. It also confirms the email belongs to an existing account. A generic response paired with email verification can reduce that leak.

## Task 2 – Login and sessions

A session cookie carries a short random ID. The server looks it up and can revoke it by deleting the row. A JWT carries claims and a signature, so it is usually larger. It can be verified without a database lookup. Immediate revocation typically needs extra server-side state.

Browser storage depends on how the credential is delivered. XSS can read a token in localStorage. An HttpOnly cookie protects both a session ID and a JWT from direct JavaScript reads, but injected code can still send requests as the user.

SameSite=Lax limits cookies on cross-site requests such as form POSTs, reducing CSRF. It still allows cookies on top-level cross-site GET navigation, so GET endpoints should only read data. SameSite does not stop XSS.
