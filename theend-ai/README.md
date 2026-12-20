# TheEnd AI
Separate experimental workspace, isolated from the existing TheEnd dashboard.

Current branch contains the initial web interface only; it does not yet execute AI tasks or generate media.

Planned architecture: task intake UI, orchestrator API, background worker, durable job queue, tool adapters for research/code/image/audio/video, artifact storage and verification, permissions and spending limits.

The platform cannot autonomously acquire paid compute, credentials, or bypass provider limits. Initial "learning" means persistent project memory and workflow improvement, not uncontrolled self-modification or model retraining.
