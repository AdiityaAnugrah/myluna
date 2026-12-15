import { DataTypes, QueryInterface } from 'sequelize';

const columnsToAdd = [
  ['returnCreditAmount', { type: DataTypes.DECIMAL(15, 2), allowNull: false, defaultValue: 0 }],
  ['receivableCreditAmount', { type: DataTypes.DECIMAL(15, 2), allowNull: false, defaultValue: 0 }],
  ['refundDueAmount', { type: DataTypes.DECIMAL(15, 2), allowNull: false, defaultValue: 0 }],
  ['refundPaidAmount', { type: DataTypes.DECIMAL(15, 2), allowNull: false, defaultValue: 0 }],
  ['refundStatus', { type: DataTypes.STRING(30), allowNull: false, defaultValue: 'NOT_REQUIRED' }],
  ['refundPaidAt', { type: DataTypes.DATE, allowNull: true }],
  ['refundPaymentMethod', { type: DataTypes.STRING(30), allowNull: true }],
  ['refundReference', { type: DataTypes.STRING(150), allowNull: true }],
  ['refundNotes', { type: DataTypes.TEXT, allowNull: true }],
] as const;

module.exports = {
  up: async (queryInterface: QueryInterface) => {
    const existingColumns = await queryInterface.describeTable('sale_returns');
    for (const [name, definition] of columnsToAdd) {
      if (!existingColumns[name]) {
        await queryInterface.addColumn('sale_returns', name, definition as any);
      }
    }
  },

  down: async (queryInterface: QueryInterface) => {
    const existingColumns = await queryInterface.describeTable('sale_returns');
    for (const [name] of [...columnsToAdd].reverse()) {
      if (existingColumns[name]) await queryInterface.removeColumn('sale_returns', name);
    }
  },
};
