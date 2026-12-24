-- The RPC is called with the server-only service role, which already has the
-- table privileges it needs. Run with those privileges instead of the owner.
alter function public.confirm_ask_monthly_decision(text,text,text,text,text,text,text)
  security invoker;
