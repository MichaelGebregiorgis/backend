import { messages as messagesDb } from "../db/index.js";
import { createNotification } from "./notificationController.js";

// Submit a new contact message
export async function submitMessage(req, res) {
    try {
        const { name, email, company, service, message, fullName, companyName } = req.body;

        // Support both old and new field names
        const finalName = fullName || name;
        const finalCompany = companyName || company;

        if (!finalName || !email || !message) {
            return res.status(400).json({ success: false, error: "Name, email, and message are required" });
        }

        const messageId = await messagesDb.create({
            fullName: finalName,
            email,
            companyName: finalCompany || null,
            service: service || null,
            message
        });

        // Create notification
        try {
            await createNotification(
                "new_message",
                null,
                "New message received",
                `From: ${finalName}`,
                messageId
            );
        } catch (notifErr) {
            console.error("Failed to create message notification:", notifErr);
        }

        return res.json({ success: true, message: "Thank you for your message. We will get back to you soon!", id: messageId });
    } catch (error) {
        console.error("Error submitting contact message:", error);
        return res.status(500).json({ success: false, error: "Failed to submit message", details: error.message });
    }
}

// Get all messages (Admin)
export async function getMessages(req, res) {
    try {
        const messages = await messagesDb.findAll();
        res.json({ success: true, messages });
    } catch (error) {
        console.error("Error fetching messages:", error);
        res.status(500).json({ success: false, error: "Failed to fetch messages", details: error.message });
    }
}

// Get single message
export async function getMessageById(req, res) {
    try {
        const { id } = req.params;
        const message = await messagesDb.findById(id);

        if (!message) {
            return res.status(404).json({ success: false, error: "Message not found" });
        }

        res.json({ success: true, message });
    } catch (error) {
        console.error("Error fetching message:", error);
        res.status(500).json({ success: false, error: "Failed to fetch message" });
    }
}

// Update message status (Admin)
export async function updateMessageStatus(req, res) {
    try {
        const { id } = req.params;
        const { status } = req.body;

        if (!["new", "read", "archived"].includes(status)) {
            return res.status(400).json({ success: false, error: "Invalid status" });
        }

        await messagesDb.updateStatus(id, status);

        res.json({ success: true, message: "Message status updated" });
    } catch (error) {
        console.error("Error updating message status:", error);
        res.status(500).json({ success: false, error: "Failed to update message status", details: error.message });
    }
}

// Delete message
export async function deleteMessage(req, res) {
    try {
        const { id } = req.params;
        await messagesDb.delete(id);
        res.json({ success: true, message: "Message deleted successfully" });
    } catch (error) {
        console.error("Error deleting message:", error);
        res.status(500).json({ success: false, error: "Failed to delete message" });
    }
}
