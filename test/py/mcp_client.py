"""Uses tools/mcp.mjs through the official Python MCP library, with a handshake and without (test/mcp.test.mjs runs it)."""
import asyncio
import sys

from mcp import ClientSession, StdioServerParameters
from mcp.client.stdio import stdio_client

NODE, SERVER, PROJECT, DOWNLOADS = sys.argv[1:5]


async def use(modern):
    params = StdioServerParameters(command=NODE, args=[SERVER, "--root", PROJECT, "--root", DOWNLOADS, "--write"])
    async with stdio_client(params) as (r, w), ClientSession(r, w) as s:
        if modern:
            assert "2026-07-28" in (await s.discover()).supported_versions
        else:
            assert (await s.initialize()).server_info.name == "betterartifacts"
        tools = (await s.list_tools()).tools
        assert len(tools) == 9, [t.name for t in tools]

        async def call(name, args, error=False, **more):
            res = await s.call_tool(name, args, **more)
            assert bool(res.is_error) == error, (name, res.content[0].text)
            return res.content[0].text

        who = {"review": "boss-bar-team", "round": 1}
        assert "boss.feedback.json" in await call("list_feedback", {})
        assert "REVIEW boss-bar-team r1" in await call("read_feedback", who)
        assert "VOTES" in await call("merge_feedback", {"review": "boss-bar-team"})
        assert "Title" in await call("feedback_issues", {**who, "format": "csv"})
        assert "review.json" in await call("review_format", {})
        assert "FEEDBACK" in await call("wait_for_feedback", {**who, "seconds": 1})
        assert "no note here has a time" in await call("export_notes", {**who, "to": "resolve"}, error=True)
        assert "Wrote" in await call("reply_feedback", {**who, "message": "Hi"})
        assert "No file" in await call("build_review", {"review_json": "nope.json"}, error=True)
        await call("read_feedback", {"review": "nope"}, error=True)

        seen = []

        async def progress(done, total, message):
            seen.append((done, total, message))

        assert "Nothing sent" in await call("wait_for_feedback", {"seconds": 2}, progress_callback=progress)
        assert seen and seen[0][1] == 2, seen
        try:
            await s.call_tool("wait_for_feedback", {"seconds": 60}, read_timeout_seconds=1)
            raise AssertionError("the wait should have been given up")
        except Exception as e:
            assert "timed out" in str(e).lower(), e
        assert "boss" in await call("list_feedback", {})  # and the server is still there


asyncio.run(use(False))
asyncio.run(use(True))
