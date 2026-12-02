# Product definition: SEOMate

**Product and users.** SEOMate is a browser extension and API for independent creators, photographers, and small online shops. A user selects an image or page and asks the service to create SEO-ready metadata, reducing repetitive catalog work. The API uses a hosted language model and stores user credits and generated history.

**Core entities.** User (identity and credits), Generation (generated metadata and timestamp), License (purchase redemption from Gumroad). The persistence models currently implement User and Generation; License is represented by redemption data rather than a separate table.

**Business impact of one hour down.** Users cannot generate or retrieve metadata while working on product listings. Creators lose productive time and a paid service loses trust; repeated outages can drive subscribers back to manual work or another tool. A small stateless API tier with health checks and a multi-node local cluster is a proportionate way to practice recovery from an instance failure.

**Operations in scope.** `GET /health` for service health; `POST /api/seo/generate` to generate metadata; `GET /api/history/{user_id}` to retrieve recent generations. The project focuses on running these operations reliably, not adding application features.

**Source and track.** The application is the existing SEOMate backend and extension in this repository, originally built for [fill in the originating course]. The infrastructure deliverables in this assignment are new. Track selected: local, three-node kind cluster, because it provides a repeatable, zero-cloud-cost way to demonstrate pod/node failure and recovery.
