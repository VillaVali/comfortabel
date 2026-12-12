import mysql from "mysql2/promise";

const connection = await mysql.createConnection(process.env.DATABASE_URL);
const [rows] = await connection.query(`
  SELECT
    COUNT(*) AS active_properties,
    SUM(addressSource = 'bag') AS bag_source_count,
    SUM(addressValidationStatus = 'validated') AS validated_count,
    SUM(street IS NOT NULL AND street <> '') AS street_count,
    SUM(houseNumber IS NOT NULL AND houseNumber <> '') AS house_number_count,
    SUM(postalCode IS NOT NULL AND postalCode <> '') AS postal_code_count,
    SUM(city IS NOT NULL AND city <> '') AS city_count,
    SUM(bagObjectId IS NOT NULL AND bagObjectId <> '') AS bag_object_id_count,
    SUM(bagNumberDesignationId IS NOT NULL AND bagNumberDesignationId <> '') AS bag_number_designation_count,
    SUM(normalizedAddressKey IS NOT NULL AND normalizedAddressKey <> '') AS normalized_key_count,
    SUM(buildYear IS NOT NULL) AS build_year_count,
    SUM(propertyType IS NOT NULL AND propertyType <> '') AS property_type_count,
    SUM(surfaceM2 IS NOT NULL) AS surface_m2_count,
    SUM(residents IS NOT NULL) AS residents_count,
    SUM(energyLabel IS NOT NULL AND energyLabel <> '') AS energy_label_count
  FROM properties
  WHERE isActive = 1
`);
console.log(JSON.stringify(rows[0]));
await connection.end();
