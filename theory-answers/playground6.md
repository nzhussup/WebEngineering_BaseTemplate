# Playground 6 - Theory answers

## Task 1 – Users and password storage

Encryption is reversible with a key. Password verification only needs to check a guess, so we store a one-way hash. A random salt makes identical passwords produce different hashes and prevents reuse of precomputed guesses. Argon2id's work factor makes every guess cost time and memory, even when someone steals the database.

Long passphrases are easier to remember than forced mixtures of character types, which often lead to predictable substitutions. This exercise uses a 12-character minimum. Current NIST guidance requires 15 for a password used as the only factor. [NIST SP 800-63B-4](https://pages.nist.gov/800-63-4/sp800-63b.html)

A 409 tells someone why registration failed. It also confirms the email belongs to an existing account. A generic response paired with email verification can reduce that leak.

## Task 2 – Login and sessions

A session cookie carries a short random ID. The server looks it up and can revoke it by deleting the row. A JWT carries claims and a signature, so it is usually larger. It can be verified without a database lookup. Immediate revocation typically needs extra server-side state.

Browser storage depends on how the credential is delivered. XSS can read a token in localStorage. An HttpOnly cookie protects both a session ID and a JWT from direct JavaScript reads, but injected code can still send requests as the user.

SameSite=Lax limits cookies on cross-site requests such as form POSTs, reducing CSRF. It still allows cookies on top-level cross-site GET navigation, so GET endpoints should only read data. SameSite does not stop XSS.

## Task 3 – Comment authorization

Authentication checks who is signed in. Authorization checks whether that person may perform the action. No valid session gives 401. A signed-in user who lacks permission gets 403.

Role-based access control gives moderators permission to delete any comment. The ownership check lets a regular user delete a comment only when its author ID matches their session user ID.

An IDOR occurs when an API accepts an object ID without checking access to that object. It is a form of broken access control. Hiding Delete helps the UI reflect permissions. The API must still check every request because clients can call it directly.

## Task 4 – API hardening

Using the OWASP 2021 categories, login limits help with A07 (Identification and Authentication Failures). Helmet, explicit CORS origins and size limits address A05 (Security Misconfiguration). Input validation reduces malformed input, while parameterized queries remain the main defense against SQL injection (A03). Secret scanning catches accidental credential commits.

A fixed window allows a set number of requests during a time period. The count resets after that period, so bursts can happen near the boundary. A token bucket refills gradually and permits short bursts up to its capacity.

Defense in depth means using independent controls together. Rate limits slow repeated logins, password hashing protects stored credentials, and server-side authorization checks what a signed-in user can do.

## Task 5 – Security review

Parameterized queries send SQL and values separately. PostgreSQL treats a search term as data, even if it contains punctuation. Validation checks the value's shape and length. Valid text can still include quotes, so validation alone cannot guarantee that string-built SQL is safe.

React escapes comment text when rendering it. A CSP on the HTML response adds a second layer by restricting which scripts can run. The API validates comment data, returns JSON with the proper content type, and should sanitize explicitly supported rich HTML before it is rendered. The frontend host needs to deliver its own CSP.
