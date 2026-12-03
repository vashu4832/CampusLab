FROM clamav/clamav:1.4
# A serial signature reload avoids holding two complete databases in Desktop memory.
RUN sed -i '/^ConcurrentDatabaseReload /d; /^MaxThreads /d' /etc/clamav/clamd.conf \
    && printf '\nConcurrentDatabaseReload no\nMaxThreads 2\n' >> /etc/clamav/clamd.conf
