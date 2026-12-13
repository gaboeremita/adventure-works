FROM ruby:3.4-slim

RUN apt-get update \
    && apt-get install -y --no-install-recommends ca-certificates curl unzip postgresql-client \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /setup

COPY . ./

CMD ["bash", "install.sh"]
