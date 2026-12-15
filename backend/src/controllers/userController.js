const bcrypt = require("bcryptjs");
const User = require("../models/userModel.js");
const { validateUsername } = require("../utils/usernameValidation");
const { saveUpload, deleteStoredFile } = require("../utils/storedFiles");

// --------------------------- UPDATE USER PREFERENCE ---------------------------
exports.updatePreference = async (req, res) => {
    try {
        const { timeFormat, resetHour, dayTaskDelete, quoteDelay, theme, quoteCategory, bookmarkStyle, wallpaperStyle, frameStyle, namePlateStyle, coverColor, tableWood } = req.body;

        const updatePayload = {};

        // ---------------- preference fields ----------------
        if (resetHour !== undefined) {
            updatePayload["preference.resetHour"] = resetHour;
        }

        if (dayTaskDelete !== undefined) {
            // Applies only to newly archived tasks.
            // Existing TaskArchive records keep their already assigned
            // retentionDeleteAt value for predictable retention behavior.
            updatePayload["preference.dayTaskDelete"] = dayTaskDelete;
        }

        if (quoteDelay !== undefined) {
            updatePayload["preference.quoteDelay"] = quoteDelay;
        }

        if (timeFormat !== undefined) {
            if (timeFormat !== "12h" && timeFormat !== "24h") {
                return res.status(400).json({ message: "Time format must be 12h or 24h." });
            }
            updatePayload["preference.timeFormat"] = timeFormat;
        }

        if (theme !== undefined) {
            updatePayload["preference.theme"] = theme;
        }

        if (bookmarkStyle !== undefined) {
            updatePayload["preference.bookmarkStyle"] = bookmarkStyle;
        }

        if (wallpaperStyle !== undefined) {
            updatePayload["preference.wallpaperStyle"] = wallpaperStyle;
        }

        if (frameStyle !== undefined) {
            updatePayload["preference.frameStyle"] = frameStyle;
        }

        if (namePlateStyle !== undefined) {
            updatePayload["preference.namePlateStyle"] = String(namePlateStyle).slice(0, 40);
        }

        if (coverColor !== undefined) {
            updatePayload["preference.coverColor"] = coverColor;
        }

        if (tableWood !== undefined) {
            updatePayload["preference.tableWood"] = tableWood;
        }

        if (quoteCategory !== undefined) {
            updatePayload["preference.quoteCategory"] = quoteCategory;
        }

        const updatedUser = await User.findByIdAndUpdate(
            req.user._id,
            updatePayload,
            { new: true, runValidators: true }
        );

        // if no user was found (just in case)
        if (!updatedUser) {
            return res.status(404).json({ message: "User not found" });
        }

        res.json({ message: "Preferences updated successfully", user: updatedUser })
        
    } catch (err) {
        console.error("[userController] updatePreference failed:", err);
        res.status(500).json({ message: "Error Updating Preferences", error: err.message })
    }
}

// --------------------------- UPDATE USER PROFILE PICTURE ---------------------------
exports.uploadProfilePicture = async (req, res) => {
    try {
        if (!req.file) {
            return res.status(400).json({ message: "No File Uploaded" })
        }

        // the new photo goes into MongoDB; the one it replaces is deleted
        const previous = req.user.profilePicture;
        const profilePicture = await saveUpload(req.file, req.user._id, "profile");
        const updatedUser = await User.findByIdAndUpdate(
            req.user._id,
            { profilePicture },
            { new: true }
        )
        if (previous && previous !== profilePicture) await deleteStoredFile(previous);

        res.json({ message: "Profile Picture Updated", user: updatedUser })
    } catch (err) {
        console.error("[userController] uploadProfilePicture failed:", err);
        res.status(500).json({ message: "Error Uploading Profile Picture", error: err.message })
    }
}

// --------------------------- UPDATE USER PROFILE ---------------------------
exports.updateProfile = async (req, res) => {
    try {
        const { username } = req.body;
        const usernameValidation = validateUsername(username);
        if (!usernameValidation.valid) {
            return res.status(400).json({ message: usernameValidation.message });
        }

        const normalizedUsername = usernameValidation.normalized;

        const existingUser = await User.findOne({
            username: normalizedUsername,
            _id: { $ne: req.user._id },
        });

        if (existingUser) {
            return res.status(400).json({ message: "Username already taken" });
        }

        const updatedUser = await User.findByIdAndUpdate(
            req.user._id,
            { username: normalizedUsername },
            { new: true, runValidators: true }
        ).select("-password");

        if (!updatedUser) {
            return res.status(404).json({ message: "User not found" });
        }

        res.json({ message: "Profile updated successfully", user: updatedUser });
    } catch (err) {
        console.error("[userController] updateProfile failed:", err);
        res.status(500).json({ message: "Error Updating Profile", error: err.message });
    }
};

// --------------------------- CHANGE USER PASSWORD ---------------------------
exports.changePassword = async (req, res) => {
    try {
        const { currentPassword, newPassword } = req.body;

        if (!currentPassword || !newPassword) {
            return res.status(400).json({ message: "Current and new password are required" });
        }

        if (newPassword.length < 8 || newPassword.length > 16) {
            return res.status(400).json({
                message: "Password must be between 8 and 16 characters",
            });
        }

        if (currentPassword === newPassword) {
            return res.status(400).json({
                message: "New password must be different from current password",
            });
        }

        const user = await User.findById(req.user._id);

        if (!user) {
            return res.status(404).json({ message: "User not found" });
        }

        const isValidPassword = await bcrypt.compare(currentPassword, user.password);
        if (!isValidPassword) {
            return res.status(401).json({ message: "Current password is incorrect" });
        }

        user.password = await bcrypt.hash(newPassword, 10);
        await user.save();

        res.json({ message: "Password updated successfully" });
    } catch (err) {
        console.error("[userController] changePassword failed:", err);
        res.status(500).json({ message: "Error Changing Password", error: err.message });
    }
};
