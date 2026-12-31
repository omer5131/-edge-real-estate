CREATE TABLE IF NOT EXISTS yad2_request_pacing (
 gate text PRIMARY KEY CHECK (gate='yad2' OR gate LIKE 'test:%'),
 next_allowed_at timestamptz NOT NULL DEFAULT '-infinity',
 cooldown_until timestamptz NOT NULL DEFAULT '-infinity',
 last_reserved_at timestamptz,
 last_throttle_at timestamptz
);

CREATE OR REPLACE FUNCTION yad2_reserve_source_request(p_gate text DEFAULT 'yad2')
RETURNS TABLE(allowed boolean, wait_until timestamptz, cooldown boolean)
LANGUAGE plpgsql AS $$
DECLARE g yad2_request_pacing%ROWTYPE; t timestamptz;
BEGIN
 INSERT INTO yad2_request_pacing(gate) VALUES(p_gate) ON CONFLICT DO NOTHING;
 SELECT * INTO g FROM yad2_request_pacing WHERE gate=p_gate FOR UPDATE;
 t:=clock_timestamp();
 IF greatest(g.next_allowed_at,g.cooldown_until)>t THEN
  RETURN QUERY SELECT false,greatest(g.next_allowed_at,g.cooldown_until),g.cooldown_until>t;
 ELSE
  UPDATE yad2_request_pacing SET last_reserved_at=t,next_allowed_at=t+interval '31 seconds' WHERE gate=p_gate;
  RETURN QUERY SELECT true,t+interval '31 seconds',false;
 END IF;
END $$;

CREATE OR REPLACE FUNCTION yad2_record_source_throttle(p_retry_after timestamptz DEFAULT NULL, p_gate text DEFAULT 'yad2')
RETURNS timestamptz LANGUAGE plpgsql AS $$
DECLARE t timestamptz:=clock_timestamp(); u timestamptz;
BEGIN
 INSERT INTO yad2_request_pacing(gate,cooldown_until,last_throttle_at)
 VALUES(p_gate,greatest(t+interval '30 minutes',p_retry_after),t)
 ON CONFLICT (gate) DO UPDATE SET cooldown_until=greatest(yad2_request_pacing.cooldown_until,EXCLUDED.cooldown_until),last_throttle_at=EXCLUDED.last_throttle_at
 RETURNING cooldown_until INTO u;
 RETURN u;
END $$;
