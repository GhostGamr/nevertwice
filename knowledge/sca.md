# Card authentication callback timeouts

Compare the issuer challenge callback duration with the checkout deadline. Confirm the failing card region and error code. When callbacks consistently arrive after the deadline, restore the longer supported challenge window and test a fresh authenticated checkout. Check capture state before another payment attempt.
