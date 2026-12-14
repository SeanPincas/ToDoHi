// Runs an existing Express controller in-process, so the assistant's tools
// reuse the same validation, defaults and errors as the app's own routes.
//
//   callController(handler, { user, body, params, query })
//     -> Promise<{ status, data }>
//
// If a controller later needs more of `req`, add it here, not to the tools.

function callController(handler, { user, body = {}, params = {}, query = {} } = {}) {
    return new Promise((resolve) => {
        let statusCode = 200;
        let settled = false;
        const finish = (data) => {
            if (settled) return;
            settled = true;
            resolve({ status: statusCode, data });
        };

        const req = { user, body, params, query, headers: {} };
        const res = {
            status(code) {
                statusCode = code;
                return res;
            },
            json(data) {
                finish(data);
                return res;
            },
            send(data) {
                finish(data);
                return res;
            },
            sendStatus(code) {
                statusCode = code;
                finish(undefined);
                return res;
            },
            end() {
                finish(undefined);
                return res;
            },
        };

        Promise.resolve()
            .then(() => handler(req, res))
            .then(() => finish(undefined)) // handler returned without responding
            .catch((err) => {
                statusCode = 500;
                finish({ message: "Something went wrong", error: err?.message });
            });
    });
}

module.exports = { callController };
