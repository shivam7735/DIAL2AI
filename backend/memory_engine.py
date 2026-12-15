
from collections import deque


class ConversationMemory:

    def __init__(self, max_turns=10):

        self.max_turns = max_turns

        self.history = deque(
            maxlen=max_turns * 2
        )

    # Store a user message
    def add_user_message(self, message):

        self.history.append({
            "role": "user",
            "content": message
        })

    # Store an AI response
    def add_assistant_message(self, message):

        self.history.append({
            "role": "assistant",
            "content": message
        })

    # Retrieve conversation history
    def get_history(self):

        return [
            message.copy()
            for message in self.history
        ]

    # Clear conversation memory
    def clear(self):

        self.history.clear()

    # Count stored messages
    def message_count(self):

        return len(self.history)
