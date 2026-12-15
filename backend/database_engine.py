
import sqlite3
from pathlib import Path
from datetime import datetime, timezone, timedelta
from uuid import uuid4

DB_PATH = (
    Path(__file__).resolve().parent.parent
    / "dial2ai.db"
)


def get_connection():

    connection = sqlite3.connect(DB_PATH)

    connection.row_factory = sqlite3.Row

    return connection



def initialize_database():

    connection = get_connection()

    try:

        connection.execute("""
            CREATE TABLE IF NOT EXISTS sessions (

                session_id TEXT PRIMARY KEY,

                source TEXT NOT NULL,

                started_at TEXT NOT NULL,

                ended_at TEXT,

                duration_seconds REAL DEFAULT 0,

                question_count INTEGER DEFAULT 0,

                status TEXT DEFAULT 'active',

                last_activity_at TEXT
            )
        """)

        # Check the existing database schema

        columns = connection.execute(
            "PRAGMA table_info(sessions)"
        ).fetchall()

        column_names = [
            column["name"] for column in columns
        ]

        # Safely upgrade existing databases

        if "last_activity_at" not in column_names:

            connection.execute("""
                ALTER TABLE sessions
                ADD COLUMN last_activity_at TEXT
            """)

        # Preserve and initialize existing records

        connection.execute("""
            UPDATE sessions
            SET last_activity_at =
                COALESCE(ended_at, started_at)
            WHERE last_activity_at IS NULL
        """)

        connection.commit()

        print("Dial2AI database initialized successfully!")

    finally:

        connection.close()





def start_session(source="websocket"):

    session_id = str(uuid4())

    started_at = datetime.now(timezone.utc).isoformat()

    connection = get_connection()

    try:

        connection.execute("""
            INSERT INTO sessions (
                session_id,
                source,
                started_at,
                last_activity_at
            )
            VALUES (?, ?, ?, ?)
        """, (
            session_id,
            source,
            started_at,
            started_at
        ))

        connection.commit()

        return session_id

    finally:

        connection.close()






def increment_question_count(session_id):

    last_activity = datetime.now(
        timezone.utc
    ).isoformat()

    connection = get_connection()

    try:

        connection.execute("""
            UPDATE sessions
            SET question_count = question_count + 1,
                last_activity_at = ?
            WHERE session_id = ?
            AND status = 'active'
        """, (
            last_activity,
            session_id
        ))

        connection.commit()

    finally:

        connection.close()



def update_session_activity(session_id):

    last_activity = datetime.now(
        timezone.utc
    ).isoformat()

    connection = get_connection()

    try:

        result = connection.execute("""
            UPDATE sessions
            SET last_activity_at = ?
            WHERE session_id = ?
            AND source = 'browser'
            AND status = 'active'
        """, (
            last_activity,
            session_id
        ))

        connection.commit()

        return result.rowcount > 0

    finally:

        connection.close()



def end_session(session_id):

    connection = get_connection()

    try:

        session = connection.execute("""
            SELECT started_at FROM sessions
            WHERE session_id = ?
            AND status = 'active'
        """, (session_id,)).fetchone()

        if session is None:
            return

        started_at = datetime.fromisoformat(
            session["started_at"]
        )

        ended_at = datetime.now(timezone.utc)

        duration = (
            ended_at - started_at
        ).total_seconds()

        connection.execute("""
            UPDATE sessions
            SET ended_at = ?,
                duration_seconds = ?,
                status = 'completed'
            WHERE session_id = ?
            AND status = 'active'
        """, (
            ended_at.isoformat(),
            duration,
            session_id
        ))

        connection.commit()

    finally:

        connection.close()



def expire_stale_browser_sessions(timeout_seconds=120):

    cutoff = (
        datetime.now(timezone.utc)
        - timedelta(seconds=timeout_seconds)
    ).isoformat()

    connection = get_connection()

    try:

        result = connection.execute("""
            UPDATE sessions

            SET ended_at = COALESCE(
                    last_activity_at, started_at
                ),

                duration_seconds = MAX(
                    0,
                    (
                        julianday(
                            COALESCE(
                                last_activity_at,
                                started_at
                            )
                        )
                        - julianday(started_at)
                    ) * 86400
                ),

                status = 'completed'

            WHERE source = 'browser'

            AND status = 'active'

            AND COALESCE(
                last_activity_at, started_at
            ) <= ?

        """, (cutoff,))

        connection.commit()

        return result.rowcount

    finally:

        connection.close()



def get_analytics():

    connection = get_connection()

    try:

        result = connection.execute("""
            SELECT
                COUNT(*) AS total_sessions,

                COALESCE(SUM(question_count), 0)
                    AS total_questions,

                COALESCE(AVG(
                    CASE WHEN status = 'completed'
                    THEN duration_seconds END
                ), 0) AS average_duration,

                COUNT(
                    CASE WHEN status = 'completed'
                    THEN 1 END
                ) AS completed_sessions,

                COUNT(
                    CASE WHEN status = 'active'
                    THEN 1 END
                ) AS active_sessions

            FROM sessions
            WHERE source != 'test'
        """).fetchone()

        analytics = dict(result)

        analytics["average_duration"] = round(
            analytics["average_duration"], 2
        )

        sources = connection.execute("""
            SELECT source, COUNT(*) AS total
            FROM sessions
            WHERE source != 'test'
            GROUP BY source
        """).fetchall()

        analytics["sources"] = [
            dict(row) for row in sources
        ]

        return analytics

    finally:

        connection.close()


