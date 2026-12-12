local exports = {
	name = "portname",
	version = "0.0.1",
	description = "Temporary GameDeck input diagnostic",
	license = "MIT",
	author = { name = "GameDeck" },
}

local output_path = "D:\\Work\\Electron\\GameDeck\\data\\mame-probe-diagnostic.json"

function exports.startplugin()
	local marker = assert(io.open(output_path .. ".loaded", "wb"))
	marker:write("loaded")
	marker:close()
	emu.register_start(function()
		local json = require("json")
		local machine = manager.machine
		local ports = {}
		for tag, port in pairs(machine.ioport.ports) do
			local fields = {}
			for key, field in pairs(port.fields) do
				fields[#fields + 1] = {
					key = tostring(key),
					name = field.name,
					mask = field.mask,
					type = machine.ioport:input_type_to_token(field.type),
					player = field.player,
					typeClass = field.type_class,
					isAnalog = field.is_analog,
					isToggle = field.is_toggle,
					deviceTag = field.device.tag,
					deviceName = field.device.name,
				}
			end
			ports[#ports + 1] = { tag = tostring(tag), fields = fields }
		end
		local output = assert(io.open(output_path, "wb"))
		output:write(json.stringify({
			format = "gamedeck-mame-input-schema",
			version = 1,
			romset = emu.romname(),
			systemName = machine.system.name,
			ports = ports,
		}, { indent = true, sort_keys = true }))
		output:close()
		machine:exit()
	end)
end

return exports
