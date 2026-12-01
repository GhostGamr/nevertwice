# Webhook signature rotation

Compare the delivery signing version with the receiver version and rotation time. During the overlap deploy both verification secrets, validate a signed test event, then retire the old secret after retries drain. Replay failed deliveries using event IDs to deduplicate.
