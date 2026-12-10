import logging
import os
import sys
from http.server import ThreadingHTTPServer

from caja_clara.config import BASE
from caja_clara.http import Handler
from caja_clara.storage import initialize, provision


if __name__ == "__main__":
    logging.basicConfig(level=logging.INFO)
    os.umask(0o077)
    if sys.argv[1:] == ["provision"]:
        provision()
    else:
        initialize()
        port = int(os.environ.get("CAJA_PORT", "3174"))
        logging.info("Caja Clara inicia en 127.0.0.1:%s%s", port, BASE)
        ThreadingHTTPServer(("127.0.0.1", port), Handler).serve_forever()
