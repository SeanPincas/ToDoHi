// Blocks account-level changes for guest accounts (password, profile,
// profile picture). Guests can still use every feature of the notebook.
module.exports = (req, res, next) => {
    if (req.user?.isGuest) {
        return res.status(403).json({
            message: "Guest notebooks can't change account details. Create an account to keep your notebook.",
        });
    }
    next();
};
