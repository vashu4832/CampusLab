FROM ghcr.io/eclipse-theia/theia-ide/theia-ide@sha256:d0acb90f52985e49ccd2ffeba78b8701429ffade463c531984506831fac6207d
USER root
RUN apt-get update && apt-get install -y --no-install-recommends gcc g++ python3 sqlite3 php-cli \
    && rm -rf /var/lib/apt/lists/*
RUN mkdir -p /run/campuslab && chown theia:theia /run/campuslab
COPY templates.mjs /opt/campuslab/templates.mjs
COPY bridge.mjs /opt/campuslab/bridge.mjs
COPY snapshot.mjs /opt/campuslab/snapshot.mjs
USER theia
ENTRYPOINT ["node","/opt/campuslab/bridge.mjs"]

